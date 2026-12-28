"use client";

import { useEffect, useState } from "react";
import { Client, type IMessage } from "@stomp/stompjs";
import SockJS from "sockjs-client";
import { API_BASE } from "@/lib/site";
import { requestLogin } from "@/lib/session";
import { parsePlayerCsv } from "./csv";
import { validateConfig, type ConfigIssue } from "./engine";
import type {
  Auction,
  AuctionDraftInput,
  AuctionListItem,
  AuctionPlayer,
  AuctionRules,
  AuctionTeam,
  InviteCard,
  InviteLink,
  InviteResolution,
  LinkableTournament,
  MyRegistration,
  RegistrationConfig,
  RegistrationsOverview,
  RegistrationSubmit,
  ServiceResult,
} from "./types";

/*
 * Auction data lives on the CricsHub API (/api/v1/auctions). This module keeps an in-memory cache so the
 * screens can read auctions synchronously through hooks, and every mutation returns the server's
 * { ok, value | error } result. Auction screens subscribe to /topic/auction.{id} so all tabs and devices
 * see bids and sales live.
 */

const BASE = `${API_BASE}/api/v1/auctions`;

type Listener = () => void;
const listeners = new Set<Listener>();
const docs = new Map<string, Auction>();
const missing = new Set<string>();
/** Auctions that failed to load for a reason other than "not found" (network, 5xx), with the message. */
const loadErrors = new Map<string, string>();
let listCache: AuctionListItem[] | null = null;
let listError: string | null = null;

function emit() {
  listeners.forEach((fn) => fn());
}

// ─── HTTP ──────────────────────────────────────────────────────────────────

/** anonymous: public endpoint; a 401 is reported instead of sending the user to sign in. */
type RequestOptions = { body?: unknown; csv?: string; idempotent?: boolean; query?: Record<string, string>; anonymous?: boolean };

async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<ServiceResult<T>> {
  const headers = new Headers();
  const token = typeof window !== "undefined" ? localStorage.getItem("jwtToken") : null;
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let body: BodyInit | undefined;
  if (opts.csv != null) {
    headers.set("Content-Type", "text/csv");
    body = opts.csv;
  } else if (opts.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(opts.body);
  } else if (method !== "GET") {
    body = ""; // Google's load balancer rejects body-less POSTs without Content-Length.
  }
  // One key per user action; the server replays the original result if the request is retried.
  // If the connection drops, the request is retried once with the same key, so a bid or sale the server
  // already applied is replayed rather than applied twice.
  if (opts.idempotent) headers.set("Idempotency-Key", crypto.randomUUID());
  const qs = opts.query ? `?${new URLSearchParams(opts.query)}` : "";

  let res: Response | null = null;
  for (let attempt = 0; attempt < (opts.idempotent ? 2 : 1) && !res; attempt++) {
    try {
      res = await fetch(`${BASE}${path}${qs}`, { method, headers, body, credentials: "include" });
    } catch {
      if (attempt === 0 && opts.idempotent) await new Promise((r) => setTimeout(r, 800));
    }
  }
  if (!res) return { ok: false, error: "Could not reach CricsHub. Check your connection and try again.", code: "NETWORK" };
  if (res.status === 401 && !opts.anonymous) {
    requestLogin(typeof window !== "undefined" ? window.location.pathname + window.location.search : undefined);
    return { ok: false, error: "Sign in to use auctions.", code: "UNAUTHENTICATED" };
  }
  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    const raw = (json as { error?: unknown } | null)?.error;
    // Spring's default error body has error as a string; ours has { code, message, fields }.
    const err = raw && typeof raw === "object" ? (raw as { code?: string; message?: string; fields?: { path: string; message: string }[] }) : undefined;
    return { ok: false, error: err?.message ?? `Request failed (${res.status}).`, code: err?.code ?? `HTTP_${res.status}`, fields: err?.fields };
  }
  // Every auction endpoint answers JSON (CSV exports use csv() below); text here is a proxy or error page.
  if (typeof json === "string") {
    return { ok: false, error: "CricsHub sent an unexpected response. Try again.", code: "BAD_RESPONSE" };
  }
  return { ok: true, value: json as T };
}

// ─── Server → UI shape ─────────────────────────────────────────────────────

type ServerAuction = Omit<Auction, "events"> & { events: Auction["events"] };

/** Normalises nulls the UI renders as text, and puts events oldest-first (the server sends newest-first). */
function fromServer(raw: ServerAuction): Auction {
  return {
    ...raw,
    tournament: raw.tournament ?? "",
    description: raw.description ?? "",
    startsAt: raw.startsAt ?? "",
    teams: raw.teams.map((t) => ({ ...t, ownerName: t.ownerName ?? "", color: t.color ?? "#8A9BA8" })),
    players: raw.players.map((p) => ({
      ...p,
      nationality: p.nationality ?? "",
      category: p.category ?? "",
      matches: p.matches ?? 0,
      battingAvg: p.battingAvg ?? "—",
      bowlingAvg: p.bowlingAvg ?? "—",
    })),
    events: [...raw.events].reverse(),
  };
}

/**
 * Socket broadcasts are the public view (role null, no phones, registration settings or the caller's own
 * player). Keep what the last GET told us so the auctioneer's and player's screens don't lose those fields.
 */
function keepPrivate(next: Auction, prev: Auction): Auction {
  const merged: Auction = { ...next, role: prev.role, myPlayerId: prev.myPlayerId, myRegistrationStatus: prev.myRegistrationStatus };
  if (prev.role !== "auctioneer") return merged;
  const teams = new Map(prev.teams.map((t) => [t.id, t]));
  const players = new Map(prev.players.map((p) => [p.id, p]));
  return {
    ...merged,
    registration: prev.registration,
    pendingRegistrations: prev.pendingRegistrations,
    handoverError: next.handoverStatus === "failed" ? prev.handoverError : null,
    teams: next.teams.map((t) => ({ ...t, appTeamId: teams.get(t.id)?.appTeamId ?? null, ownerPhone: teams.get(t.id)?.ownerPhone ?? null })),
    players: next.players.map((p) => ({ ...p, phone: players.get(p.id)?.phone ?? null })),
  };
}

/** Caches a server document if it is not older than what we have, and notifies the screens. */
function store(raw: ServerAuction): Auction {
  let next = fromServer(raw);
  const prev = docs.get(next.id);
  if (prev && (prev.revision ?? 0) > (next.revision ?? 0)) return prev;
  if (next.role == null && prev?.role) next = keepPrivate(next, prev);
  docs.set(next.id, next);
  missing.delete(next.id);
  if (listCache) {
    listCache = listCache.map((row) =>
      row.id === next.id
        ? {
            ...row,
            name: next.name,
            tournament: next.tournament,
            status: next.status,
            archived: next.archived,
            startsAt: next.startsAt,
            updatedAt: next.updatedAt,
            teamCount: next.teams.length,
            playerCount: next.players.length,
          }
        : row,
    );
  }
  emit();
  return next;
}

async function mutate(
  id: string,
  method: string,
  path: string,
  opts?: RequestOptions,
): Promise<ServiceResult<Auction>> {
  const result = await request<ServerAuction>(method, `/${id}${path}`, opts);
  if (!result.ok) {
    // Another device may have moved the auction on; resync so the screen shows the real state.
    if (result.code === "STALE_STATE" || result.code === "LOT_OPEN" || result.code === "NO_LOT") void refresh(id);
    if (result.code === "STALE_STATE") return { ...result, error: "Updated from another device. Showing the latest." };
    return result;
  }
  if (!isServerAuction(result.value)) {
    // The change went through but the reply wasn't an auction; reload so the screen shows the real state.
    await refresh(id);
    const doc = docs.get(id);
    return doc ? { ok: true, value: doc } : { ok: false, error: "Saved, but could not reload the auction.", code: "BAD_RESPONSE" };
  }
  return { ok: true, value: store(result.value) };
}

function isServerAuction(v: unknown): v is ServerAuction {
  const a = v as ServerAuction | null;
  return !!a && typeof a === "object" && typeof a.id === "string" && Array.isArray(a.teams) && Array.isArray(a.players) && Array.isArray(a.bids) && Array.isArray(a.events);
}

async function refresh(id: string): Promise<void> {
  const result = await request<ServerAuction>("GET", `/${id}`);
  if (result.ok && isServerAuction(result.value)) {
    loadErrors.delete(id);
    store(result.value);
    return;
  }
  if (docs.has(id)) return; // keep showing what we have; the socket or the next refresh catches up
  const code = result.ok ? "BAD_RESPONSE" : result.code;
  if (code === "NOT_FOUND" || code === "FORBIDDEN" || code === "BAD_REQUEST" || code === "HTTP_404" || code === "HTTP_403" || code === "HTTP_400") {
    // Not found or not visible to you.
    missing.add(id);
    loadErrors.delete(id);
  } else {
    // Network trouble or a server error: say so and offer a retry instead of "not found".
    loadErrors.set(id, result.ok ? "CricsHub sent an unexpected response." : result.error);
  }
  emit();
}

/** CSV exports straight from the server. */
async function csv(path: string): Promise<ServiceResult<string>> {
  const headers = new Headers();
  const token = localStorage.getItem("jwtToken");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  try {
    const res = await fetch(`${BASE}${path}`, { headers, credentials: "include" });
    if (!res.ok) return { ok: false, error: `Export failed (${res.status}).` };
    return { ok: true, value: await res.text() };
  } catch {
    return { ok: false, error: "Could not reach CricsHub." };
  }
}

/** Every page of a list query (the API caps pageSize at 100). */
async function fetchAllPages(query: Record<string, string>): Promise<ServiceResult<AuctionListItem[]>> {
  const pageSize = 100;
  const rows: AuctionListItem[] = [];
  for (let page = 1; page <= 20; page++) {
    const result = await request<{ items: AuctionListItem[]; total?: number }>("GET", "", { query: { ...query, page: String(page), pageSize: String(pageSize) } });
    if (!result.ok) return result;
    if (!Array.isArray(result.value?.items)) return { ok: false, error: "CricsHub sent an unexpected response.", code: "BAD_RESPONSE" };
    rows.push(...result.value.items);
    const total = result.value.total;
    if (result.value.items.length < pageSize || (total != null && rows.length >= total)) break;
  }
  return { ok: true, value: rows };
}

async function refreshList(): Promise<void> {
  const [active, archived] = await Promise.all([fetchAllPages({}), fetchAllPages({ status: "archived" })]);
  if (!active.ok) {
    // Keep showing the last good list; on first load, stop the skeleton and show the error.
    listError = active.error;
    if (listCache == null) listCache = [];
    emit();
    return;
  }
  listError = null;
  listCache = [...active.value, ...(archived.ok ? archived.value : [])].map((row) => ({
    ...row,
    tournament: row.tournament ?? "",
    startsAt: row.startsAt ?? "",
  }));
  emit();
}

/** Same fields the app uses: format = league structure, type = overs per innings, ballType upper-case. */
export interface NewTournamentInput {
  name: string;
  format: "SINGLE_ROUND_ROBIN" | "DOUBLE_ROUND_ROBIN" | "CUSTOM";
  ballType: "TENNIS" | "LEATHER";
  /** Overs per innings (optional). */
  type?: string;
  startDate: string;
  endDate: string;
  matchesPerDay?: number;
  venues?: string[];
}

type TeamInput = Omit<AuctionTeam, "id">;
type PlayerInput = Omit<AuctionPlayer, "id" | "status" | "soldToTeamId" | "soldPrice" | "queueOrder">;

/** name and shortName are required; the rest is optional. */
function teamBody(team: TeamInput) {
  return {
    name: team.name,
    shortName: team.shortName,
    ownerName: team.ownerName || undefined,
    color: team.color || undefined,
    purseOverride: team.purseOverride,
    appTeamId: team.appTeamId ?? "",
    ownerPhone: team.ownerPhone ?? "",
  };
}

/** name, role and basePrice are required; blank optional fields are left out. */
function playerBody(p: PlayerInput) {
  const text = (v: string | null | undefined) => (v && v.trim() && v !== "—" ? v.trim() : undefined);
  return {
    name: p.name,
    role: p.role,
    basePrice: p.basePrice,
    nationality: text(p.nationality),
    category: text(p.category),
    matches: p.matches || undefined,
    battingAvg: text(p.battingAvg),
    bowlingAvg: text(p.bowlingAvg),
    phone: p.phone ?? "",
  };
}

// ─── Service ───────────────────────────────────────────────────────────────

export const auctionService = {
  /** Cached copy of an auction already loaded by a screen. */
  get(id: string): Auction | null {
    return docs.get(id) ?? null;
  },

  /** INR per auction (0 = free) and how many are paid for but not created yet. */
  price: () => request<{ price: number; paidUnused: number }>("GET", "/price"),

  /** Fails with code PAYMENT_REQUIRED when the organiser has no unused auction payment. */
  async createDraft(input?: Partial<AuctionDraftInput>): Promise<ServiceResult<Auction>> {
    const result = await request<ServerAuction>("POST", "", {
      body: {
        name: input?.name?.trim() || "Untitled auction",
        tournament: input?.tournament?.trim() || undefined,
        description: input?.description?.trim() || undefined,
        startsAt: input?.startsAt || undefined,
        timezone: input?.timezone || "Asia/Kolkata",
        visibility: input?.visibility || "private",
      },
    });
    if (!result.ok) return result;
    const doc = store(result.value);
    void refreshList();
    return { ok: true, value: doc };
  },

  saveDetails: (id: string, input: AuctionDraftInput) => mutate(id, "PATCH", "", { body: input }),
  /** Only once the auction is completed: links an existing CricsHub tournament and pushes the squads in one call. */
  linkTournament: (id: string, tournamentId: string) => mutate(id, "PATCH", "", { body: { tournamentId } }),
  saveRules: (id: string, rules: AuctionRules) => mutate(id, "PUT", "/rules", { body: rules }),

  addTeam: (id: string, team: TeamInput) => mutate(id, "POST", "/teams", { body: teamBody(team) }),
  updateTeam: (id: string, teamId: string, team: TeamInput) => mutate(id, "PATCH", `/teams/${teamId}`, { body: teamBody(team) }),
  removeTeam: (id: string, teamId: string) => mutate(id, "DELETE", `/teams/${teamId}`),

  addPlayer: (id: string, p: PlayerInput) => mutate(id, "POST", "/players", { body: playerBody(p) }),
  updatePlayer: (id: string, playerId: string, p: PlayerInput) => mutate(id, "PATCH", `/players/${playerId}`, { body: playerBody(p) }),
  removePlayer: (id: string, playerId: string) => mutate(id, "DELETE", `/players/${playerId}`),

  async importPlayers(
    id: string,
    csv: string,
  ): Promise<ServiceResult<{ auction: Auction | null; imported: number; errors: { row: number; message: string }[] }>> {
    const result = await request<{ imported: number; errors: { row: number; message: string }[] }>("POST", `/${id}/players/import`, { csv });
    if (!result.ok) return result;
    await refresh(id);
    return { ok: true, value: { auction: docs.get(id) ?? null, ...result.value } };
  },

  /** Client-side preview while typing; the server re-validates on import. */
  previewCsv(csv: string) {
    return parsePlayerCsv(csv, 0);
  },

  /** Server checks for the Review step (adds tournament checks the browser cannot know). */
  async validate(id: string): Promise<ServiceResult<ConfigIssue[]>> {
    const result = await request<{ issues: ConfigIssue[] }>("POST", `/${id}/validate`);
    return result.ok ? { ok: true, value: result.value.issues } : result;
  },

  /** Instant local checks for the cached auction (used before the server answers). */
  localIssues(id: string): ConfigIssue[] {
    const a = docs.get(id);
    return a ? validateConfig(a) : [];
  },

  publish: (id: string) => mutate(id, "POST", "/publish"),
  /**
   * Registrations still pending or waitlisted make the server answer REGISTRATIONS_PENDING; call again with
   * "reject" (tell them they weren't selected) or "expire" (leave them out quietly).
   */
  start: (id: string, pending?: "reject" | "expire") =>
    mutate(id, "POST", "/start", { idempotent: true, query: pending ? { pending } : undefined }),
  pause: (id: string) => mutate(id, "POST", "/pause"),
  resume: (id: string) => mutate(id, "POST", "/resume"),
  presentNext: (id: string) => mutate(id, "POST", "/lots/next"),

  placeBid: (id: string, teamId: string) => mutate(id, "POST", "/bids", { body: { teamId }, idempotent: true }),

  sell: (id: string) => mutate(id, "POST", "/lots/sell", { idempotent: true }),
  unsold: (id: string) => mutate(id, "POST", "/lots/unsold", { idempotent: true }),
  defer: (id: string) => mutate(id, "POST", "/lots/defer", { idempotent: true }),
  reopen: (id: string, playerId: string) => mutate(id, "POST", `/players/${playerId}/reopen`),
  withdraw: (id: string, playerId: string) => mutate(id, "POST", `/players/${playerId}/withdraw`),
  undo: (id: string) => mutate(id, "POST", "/undo", { idempotent: true }),
  /** Short squads don't block; results flag them (belowMinSquad). */
  complete: (id: string) => mutate(id, "POST", "/complete", { idempotent: true }),
  cancel: (id: string) => mutate(id, "POST", "/cancel"),
  archive: (id: string) => mutate(id, "POST", "/archive"),
  /** Retries pushing teams and squads into the linked tournament after a failed link. */
  handover: (id: string) => mutate(id, "POST", "/handover"),
  /** Only once the auction is completed: creates a CricsHub tournament, links it and pushes the squads. */
  createTournament: (id: string, input: NewTournamentInput) => mutate(id, "POST", "/create-tournament", { body: input }),

  async linkableTournaments(): Promise<ServiceResult<LinkableTournament[]>> {
    return request<LinkableTournament[]>("GET", "/linkable-tournaments");
  },

  /** Results CSV straight from the server. */
  resultsCsv: (id: string) => csv(`/${id}/results.csv`),

  // ─── Self-registration (auctioneer) ──────────────────────────────────────

  /** Turning registration on also creates the default invite link. */
  saveRegistration: (id: string, config: RegistrationConfig) => mutate(id, "PUT", "/registration", { body: config }),
  registrations: (id: string) => request<RegistrationsOverview>("GET", `/${id}/registrations`),
  registrationsCsv: (id: string) => csv(`/${id}/registrations.csv`),
  approve: (id: string, registrationId: string, input: { category?: string; basePrice?: number } = {}) =>
    mutate(id, "POST", `/registrations/${registrationId}/approve`, { body: input }),
  reject: (id: string, registrationId: string, reason?: string) =>
    mutate(id, "POST", `/registrations/${registrationId}/reject`, { body: { reason: reason?.trim() || null } }),
  waitlist: (id: string, registrationId: string) => mutate(id, "POST", `/registrations/${registrationId}/waitlist`),
  approvePayment: (id: string, registrationId: string) => mutate(id, "POST", `/registrations/${registrationId}/payment/approve`),
  rejectPayment: (id: string, registrationId: string, reason?: string) =>
    mutate(id, "POST", `/registrations/${registrationId}/payment/reject`, { body: { reason: reason?.trim() || null } }),
  offerPlace: (id: string, registrationId: string) => mutate(id, "POST", `/registrations/${registrationId}/offer-place`),
  createInviteLink: (id: string, input: { label?: string; expiresAt?: string | null; maxUses?: number | null }) =>
    request<InviteLink>("POST", `/${id}/invite-links`, { body: input }),
  revokeInviteLink: (id: string, linkId: string) => request<InviteLink>("POST", `/${id}/invite-links/${linkId}/revoke`),

  // ─── OBS / vMix link ─────────────────────────────────────────────────────

  /** The secret for the sign-in-free big screen, created on first use. `renew` replaces it; the old link dies. */
  streamLink: (id: string, renew = false) =>
    request<{ token: string | null }>("POST", `/${id}/stream-link`, renew ? { query: { renew: "true" } } : {}),
  cancelStreamLink: (id: string) => request<{ token: string | null }>("DELETE", `/${id}/stream-link`),
  /** What is on air in the OBS/vMix overlay, besides the automatic player card. */
  overlay: (id: string) => request<OverlayState>("GET", `/${id}/overlay`),
  setOverlay: (id: string, state: OverlayState) => request<OverlayState>("PUT", `/${id}/overlay`, { body: state }),

  // ─── Self-registration (player) ──────────────────────────────────────────

  /** No sign-in needed: what the invite landing page shows. */
  inviteCard: (code: string) => request<InviteCard>("GET", `/invites/${encodeURIComponent(code)}`, { anonymous: true }),
  /** Signed in: which screen to show, with form settings and profile pre-fill. */
  resolveInvite: (code: string) => request<InviteResolution>("GET", `/invites/${encodeURIComponent(code)}/me`),
  register: (code: string, input: RegistrationSubmit) =>
    request<MyRegistration>("POST", `/invites/${encodeURIComponent(code)}/registrations`, { body: input }),
  myRegistrations: () => request<MyRegistration[]>("GET", "/me/registrations"),
  submitRegistrationPayment: (registrationId: string, utr: string, screenshotUrl?: string) =>
    request<MyRegistration>("POST", `/me/registrations/${registrationId}/payment`, { body: screenshotUrl ? { utr, screenshotUrl } : { utr } }),
  withdrawRegistration: (registrationId: string) => request<MyRegistration>("POST", `/me/registrations/${registrationId}/withdraw`),

  refresh,
};

/** CricsHub teams the signed-in user created, for "Link existing team". */
export async function fetchMyCricshubTeams(): Promise<{ id: string; name: string }[]> {
  const headers = new Headers();
  const token = localStorage.getItem("jwtToken");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  try {
    const res = await fetch(`${API_BASE}/api/v1/teams/my-teams`, { headers, credentials: "include" });
    if (!res.ok) return [];
    const json = await res.json();
    const me = localStorage.getItem("userUUID");
    const teams = (json.data ?? []) as { id: string; name: string; creator?: { id?: string } }[];
    return teams.filter((t) => !me || t.creator?.id === me).map((t) => ({ id: t.id, name: t.name }));
  } catch {
    return [];
  }
}

// ─── Real-time ─────────────────────────────────────────────────────────────

const sockets = new Map<string, { client: Client; users: number }>();

/** One STOMP connection per open auction, shared by every component showing it. */
function subscribe(id: string): () => void {
  const existing = sockets.get(id);
  if (existing) {
    existing.users += 1;
    return () => release(id);
  }
  const token = localStorage.getItem("jwtToken");
  let failures = 0;
  const client = new Client({
    webSocketFactory: () => new SockJS(`${API_BASE}/ws`),
    connectHeaders: token ? { Authorization: `Bearer ${token}` } : {},
    reconnectDelay: 3000,
    heartbeatIncoming: 10000,
    heartbeatOutgoing: 10000,
    // The server refused us (private auction, expired token): stop reconnecting every 3s. Screens still
    // load over HTTP, and the focus refresh below keeps them reasonably fresh.
    onStompError: (frame) => {
      const reason = `${frame.headers.message ?? ""} ${frame.body ?? ""}`;
      if (/denied|forbidden|unauthori[sz]ed|not allowed|access/i.test(reason)) void client.deactivate();
    },
    onWebSocketClose: () => {
      // Back off while the server is unreachable: 3s, 6s, 12s… up to a minute.
      failures += 1;
      client.reconnectDelay = Math.min(3000 * 2 ** Math.min(failures, 5), 60000);
    },
    onConnect: () => {
      failures = 0;
      client.reconnectDelay = 3000;
      client.subscribe(`/topic/auction.${id}`, (msg: IMessage) => {
        try {
          const data = JSON.parse(msg.body) as { auction?: ServerAuction };
          if (!data.auction) return;
          store(data.auction);
          // Registration changes alter fields the public broadcast leaves out (pending count, own status).
          if (data.auction.events[0]?.type.startsWith("registration")) void refresh(id);
        } catch {
          /* ignore malformed frames */
        }
      });
      // Catch up on anything missed while disconnected.
      void refresh(id);
    },
  });
  client.activate();
  sockets.set(id, { client, users: 1 });
  return () => release(id);
}

function release(id: string) {
  const entry = sockets.get(id);
  if (!entry) return;
  entry.users -= 1;
  if (entry.users <= 0) {
    void entry.client.deactivate();
    sockets.delete(id);
  }
}

// ─── Hooks ─────────────────────────────────────────────────────────────────

function useStoreVersion() {
  const [, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    listeners.add(bump);
    return () => {
      listeners.delete(bump);
    };
  }, []);
}

/** Dashboard rows. null while loading. Refreshes on mount and when the tab regains focus. */
export function useAuctionList(): AuctionListItem[] | null {
  useStoreVersion();
  useEffect(() => {
    void refreshList();
    const onFocus = () => void refreshList();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
  return listCache;
}

/** Full auction with live updates. undefined while loading, null if missing or not visible to you. */
export function useAuction(id: string): Auction | null | undefined {
  useStoreVersion();
  useEffect(() => {
    void refresh(id);
    return subscribe(id);
  }, [id]);
  if (missing.has(id)) return null;
  return docs.get(id);
}

/** Why an auction couldn't load (network or server error), or null. Distinct from "not found". */
export function useAuctionLoadError(id: string): { error: string | null; retry: () => void } {
  useStoreVersion();
  return {
    error: docs.has(id) ? null : (loadErrors.get(id) ?? null),
    retry: () => {
      loadErrors.delete(id);
      emit();
      void refresh(id);
    },
  };
}

/** Why the auction list couldn't load, or null. */
export function useAuctionListError(): { error: string | null; retry: () => void } {
  useStoreVersion();
  return { error: listError, retry: () => void refreshList() };
}

// ─── OBS / vMix page ───────────────────────────────────────────────────────

const STREAM_POLL_MS = 1000;

/**
 * The auction behind a stream link, kept current by polling: undefined while loading, null once the link is off.
 * Deliberately separate from the cache and socket above, which need a signed-in user. No login is sent, so the
 * page shows the same thing on any computer. Connection drops keep the last picture on air and retry.
 */
export interface OverlayState {
  lowerThird: boolean;
  widget: "none" | "purses" | "squad";
  squadTeamId: string | null;
}

export const DEFAULT_OVERLAY: OverlayState = { lowerThird: true, widget: "none", squadTeamId: null };

/** The overlay page's on-air settings, polled with the stream link (no login). */
export function useStreamOverlay(token: string): OverlayState {
  const [state, setState] = useState<OverlayState>(DEFAULT_OVERLAY);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const ctl = new AbortController();
      const timeout = setTimeout(() => ctl.abort(), 8000);
      try {
        const res = await fetch(`${BASE}/stream/${encodeURIComponent(token)}/overlay`, {
          credentials: "omit",
          cache: "no-store",
          signal: ctl.signal,
        });
        if (res.ok && !stopped) {
          const next = (await res.json()) as OverlayState;
          setState((prev) =>
            prev.lowerThird === next.lowerThird && prev.widget === next.widget && prev.squadTeamId === next.squadTeamId
              ? prev
              : next,
          );
        }
      } catch {
        // keep the last state; try again on the next tick
      } finally {
        clearTimeout(timeout);
        if (!stopped) timer = setTimeout(poll, 1500);
      }
    };
    void poll();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [token]);
  return state;
}

export function useStreamAuction(token: string): Auction | null | undefined {
  const [auction, setAuction] = useState<Auction | null | undefined>(undefined);
  useEffect(() => {
    let stopped = false;
    // Plain AbortController: AbortSignal.any/timeout are missing from the browser inside older OBS versions.
    let request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let revision: number | undefined;
    const poll = async () => {
      let delay = STREAM_POLL_MS;
      const current = new AbortController();
      request = current;
      const timeout = setTimeout(() => current.abort(), 10_000);
      try {
        const qs = revision === undefined ? "" : `?revision=${revision}`;
        const res = await fetch(`${BASE}/stream/${encodeURIComponent(token)}${qs}`, {
          credentials: "omit",
          cache: "no-store",
          signal: current.signal,
        });
        if (stopped) return;
        if (res.status === 404) {
          setAuction(null);
          return;
        }
        if (res.status === 200) {
          const next = fromServer((await res.json()) as ServerAuction);
          revision = next.revision;
          if (!stopped) setAuction(next);
        } else if (res.status !== 204) {
          delay = 5000; // rate limited or the server is restarting
        }
      } catch {
        delay = 2000;
      } finally {
        clearTimeout(timeout);
      }
      if (!stopped) timer = setTimeout(() => void poll(), delay);
    };
    void poll();
    return () => {
      stopped = true;
      request?.abort();
      clearTimeout(timer);
    };
  }, [token]);
  return auction;
}
