"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AppHeader } from "@/app/components/layout/AppHeader";
import { AuctionStatusBadge, ConfirmDialog, PendingStartDialog } from "@/app/components/auction/chrome";
import { OnAirPanel, StreamLinkDialog } from "@/app/components/auction/StreamLink";
import { Alert, Button, Modal, useToast, cn } from "@/app/components/ui";
import {
  activeBids,
  highestBid,
  nextBidAmount,
  queue,
  shortSquads,
  squadOf,
  teamBudget,
  teamCanBid,
  teamRemaining,
} from "@/lib/auction/engine";
import { elapsedLabel, inr } from "@/lib/auction/format";
import { auctionService } from "@/lib/auction/store";
import type { Auction } from "@/lib/auction/types";
import { ROLE_LABEL } from "@/lib/auction/types";

type Result = { ok: boolean; error?: string; code?: string };
type Confirm = "sell" | "unsold" | "end" | "undo" | "finish" | null;

/** ₹1.4L / ₹80K: short enough for a team button. */
function compactInr(n: number): string {
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(n % 10_000_000 ? 2 : 0)}Cr`;
  if (n >= 100_000) return `₹${(n / 100_000).toFixed(n % 100_000 ? 1 : 0)}L`;
  if (n >= 1_000) return `₹${Math.round(n / 1_000)}K`;
  return `₹${n}`;
}

/**
 * The auctioneer's console, built for the room: no site navigation, the money first, every team one key or tap
 * away, and every disabled control saying why. On phones the lot actions stay pinned to the bottom of the screen.
 */
export function LiveConsole({ auction }: { auction: Auction }) {
  const toast = useToast();
  const [now, setNow] = useState(() => Date.now());
  const [streamOpen, setStreamOpen] = useState(false);
  const [sideTab, setSideTab] = useState<"purse" | "next" | "log">("purse");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // State updates are async, so two clicks (or key presses) in the same tick would both see busy=false.
  const busyRef = useRef(false);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [pendingStart, setPendingStart] = useState<string | null>(null);

  useEffect(() => {
    if (auction.status !== "live") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [auction.status]);

  const live = auction.status === "live";
  const running = live || auction.status === "paused";
  const player = auction.players.find((p) => p.id === auction.currentPlayerId) ?? null;
  const onBlock = player?.status === "in_auction";
  const top = player ? highestBid(auction, player.id) : undefined;
  const leader = auction.teams.find((t) => t.id === top?.teamId);
  const next = nextBidAmount(auction);
  const waiting = queue(auction);
  const deferred = auction.players.filter((p) => p.status === "deferred");
  const sold = auction.players.filter((p) => p.status === "sold").length;
  const unsold = auction.players.filter((p) => p.status === "unsold").length;
  const pool = auction.players.filter((p) => p.status !== "withdrawn").length;
  const lot = Math.min(pool, sold + unsold + (onBlock ? 1 : 0));
  const short = shortSquads(auction);
  const lastEvent = [...auction.events].reverse().find((e) => !e.reverted);

  const run = async (fn: () => Promise<Result>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await fn();
      if (!result.ok) {
        if (result.code === "REGISTRATIONS_PENDING") {
          // The auctioneer decides what happens to registrations nobody approved.
          setPendingStart(result.error ?? "Some registrations still need a decision.");
          setError(null);
        } else {
          setError(result.error ?? "That action was rejected.");
          toast(result.error ?? "Rejected", { tone: result.code === "STALE_STATE" ? "info" : "error" });
        }
      } else setError(null);
    } catch {
      setError("Something went wrong. Check your connection and try again.");
      toast("Something went wrong", { tone: "error" });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const bidState = (teamId: string) => {
    if (!player || !onBlock || next == null) return { ok: false, reason: "Waiting for a player" };
    if (top?.teamId === teamId) return { ok: false, reason: "Leading" };
    const check = teamCanBid(auction, teamId, next, player);
    return { ok: check.ok, reason: check.reason };
  };
  const bid = (teamId: string) => {
    if (!live || !bidState(teamId).ok) return;
    void run(() => auctionService.placeBid(auction.id, teamId));
  };

  // Ending: players still waiting or deferred block completion on the server, so settle them first.
  const requestEnd = () => setConfirm(waiting.length > 0 || deferred.length > 0 || onBlock ? "finish" : "end");
  const bringBackDeferred = () =>
    run(async () => {
      for (const p of deferred) {
        const r = await auctionService.reopen(auction.id, p.id);
        if (!r.ok) return r;
      }
      toast(`${deferred.length} deferred player${deferred.length === 1 ? "" : "s"} back in the queue.`, { tone: "success" });
      return { ok: true };
    });
  const withdrawRestAndEnd = () =>
    run(async () => {
      for (const p of [...waiting, ...deferred]) {
        const r = await auctionService.withdraw(auction.id, p.id);
        if (!r.ok) return r;
      }
      return auctionService.complete(auction.id);
    });

  // Keyboard: 1–9 bid, S sell, U unsold, D defer, N next, Z undo, P pause/resume. Never while typing or in a dialog.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || confirm || pendingStart) return;
      const key = e.key.toLowerCase();
      const index = Number(key) - 1;
      if (Number.isInteger(index) && index >= 0 && index < Math.min(9, auction.teams.length)) {
        e.preventDefault();
        bid(auction.teams[index].id);
        return;
      }
      if (busyRef.current) return;
      if (key === "s" && live && onBlock && top) setConfirm("sell");
      else if (key === "u" && live && onBlock && !top) setConfirm("unsold");
      else if (key === "d" && live && onBlock && !top) void run(() => auctionService.defer(auction.id));
      else if (key === "n" && live && !onBlock) void run(() => auctionService.presentNext(auction.id));
      else if (key === "z" && running) setConfirm("undo");
      else if (key === "p" && running) void run(() => (live ? auctionService.pause(auction.id) : auctionService.resume(auction.id)));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const raceTeams = [...auction.teams]
    .map((t) => ({ team: t, left: teamRemaining(auction, t.id), budget: teamBudget(auction, t) }))
    .sort((a, b) => b.left - a.left);
  const lotBids = player ? [...activeBids(auction, player.id)].reverse() : [];
  const step = top && next != null ? next - top.amount : null;
  const tint = leader?.color ?? null;
  const initialsOf = (name: string) =>
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase();

  return (
    <>
      <AppHeader
        showNav={false}
        context={auction.name}
        trailing={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStreamOpen(true)}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-[13px] font-semibold text-fg hover:border-line-strong"
            >
              <i className="ri-link" aria-hidden /> <span className="hidden sm:inline">Stream links</span>
            </button>
            <Link
              href={`/auctions/${auction.id}/watch?screen=big`}
              target="_blank"
              className="hidden h-9 items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 text-[13px] font-semibold text-fg hover:border-line-strong sm:flex"
            >
              <i className="ri-tv-2-line" aria-hidden /> Big screen
            </Link>
            <Link
              href={`/auctions/${auction.id}`}
              className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium text-fg-muted hover:text-fg"
            >
              Exit
            </Link>
          </div>
        }
      />

      <main className="container-page space-y-4 pb-6 pt-3 sm:pt-4">
        {/* Status bar: where the auction is, and the controls that change its state. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-line bg-surface px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2 sm:hidden">
            <span className="truncate font-semibold">{auction.name}</span>
          </div>
          <AuctionStatusBadge status={auction.status} />
          {running && (
            <span className="flex items-center gap-1.5 font-mono text-sm tabular-nums text-fg-muted">
              <i className="ri-time-line" aria-hidden />
              {elapsedLabel(auction, now)}
            </span>
          )}
          <div className="flex min-w-[200px] flex-1 items-center gap-3">
            <span className="whitespace-nowrap text-xs font-semibold text-fg">
              Lot {Math.max(lot, 1)} <span className="font-normal text-fg-subtle">of {pool}</span>
            </span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-canvas" aria-hidden>
              <span className="block h-full rounded-full bg-gradient-to-r from-primary to-accent" style={{ width: `${pool ? ((sold + unsold) / pool) * 100 : 0}%` }} />
            </span>
            <span className="hidden items-center gap-3 whitespace-nowrap text-xs md:flex">
              <span className="flex items-center gap-1 text-success-soft-fg">
                <i className="ri-checkbox-circle-fill" aria-hidden /> {sold} sold
              </span>
              <span className="flex items-center gap-1 text-fg-muted">
                <i className="ri-close-circle-line" aria-hidden /> {unsold} unsold
              </span>
              {deferred.length > 0 && (
                <span className="flex items-center gap-1 text-warning-soft-fg">
                  <i className="ri-time-line" aria-hidden /> {deferred.length} deferred
                </span>
              )}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {auction.status === "scheduled" && (
              <Button disabled={busy} onClick={() => run(() => auctionService.start(auction.id))}>
                Start auction
              </Button>
            )}
            {live && (
              <Button variant="outline" size="sm" disabled={busy} onClick={() => run(() => auctionService.pause(auction.id))}>
                <i className="ri-pause-fill" aria-hidden /> Pause <kbd className="ml-1 font-mono text-[11px] text-fg-subtle">P</kbd>
              </Button>
            )}
            {auction.status === "paused" && (
              <Button size="sm" disabled={busy} onClick={() => run(() => auctionService.resume(auction.id))}>
                <i className="ri-play-fill" aria-hidden /> Resume <kbd className="ml-1 font-mono text-[11px] opacity-70">P</kbd>
              </Button>
            )}
            {running && (
              <Button variant="ghost" size="sm" className="text-danger-soft-fg" disabled={busy} onClick={requestEnd}>
                End auction
              </Button>
            )}
          </div>
        </div>

        {auction.status === "paused" && (
          <Alert tone="warning" title="Paused">
            Bids and the queue stay as they are until you resume.
          </Alert>
        )}
        {error && (
          <Alert tone="danger" title="Action blocked">
            {error}
          </Alert>
        )}

        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex min-w-0 flex-col gap-4">
            {/* The lot: who is up and, above all, the money. Tinted with the leading team's colour. */}
            {!player || player.status === "withdrawn" ? (
              <section className="flex flex-col items-center rounded-card border border-dashed border-line-strong bg-surface px-5 py-12 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-soft text-2xl text-primary-soft-fg" aria-hidden>
                  <i className="ri-auction-line" />
                </span>
                <p className="mt-4 font-display text-3xl font-bold uppercase">No player on the block</p>
                <p className="mt-2 max-w-md text-sm text-fg-muted">
                  {waiting.length
                    ? `${waiting.length} waiting. Next up: ${waiting[0].name}.`
                    : deferred.length
                      ? `Queue is empty. ${deferred.length} deferred player${deferred.length === 1 ? "" : "s"} can come back.`
                      : "Everyone has been through the block. End the auction when you're ready."}
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {waiting.length > 0 ? (
                    <Button size="lg" disabled={busy || !live} onClick={() => run(() => auctionService.presentNext(auction.id))}>
                      Call {waiting[0].name} <kbd className="ml-1 font-mono text-[11px] opacity-70">N</kbd>
                    </Button>
                  ) : deferred.length > 0 ? (
                    <Button disabled={busy || !running} onClick={() => void bringBackDeferred()}>
                      Bring back deferred players
                    </Button>
                  ) : (
                    running && (
                      <Button disabled={busy} onClick={requestEnd}>
                        End auction
                      </Button>
                    )
                  )}
                </div>
              </section>
            ) : (
              <section
                aria-label="On the block"
                className="relative overflow-hidden rounded-card border border-line bg-surface transition-[background-image] duration-500"
                style={
                  tint
                    ? { backgroundImage: `radial-gradient(120% 160% at 100% 0%, color-mix(in srgb, ${tint} 30%, transparent), transparent 62%)` }
                    : undefined
                }
              >
                <div className="grid gap-5 p-4 sm:p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] md:items-center">
                  {/* Player */}
                  <div className="flex min-w-0 gap-4">
                    <span className="flex h-24 w-24 flex-shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-well font-display text-3xl font-bold ring-2 ring-accent ring-offset-2 ring-offset-surface sm:h-28 sm:w-28">
                      {player.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={player.photoUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        initialsOf(player.name)
                      )}
                    </span>
                    <div className="flex min-w-0 flex-col justify-center">
                      <div className="flex flex-wrap gap-1.5">
                        <span className="rounded-md bg-accent-soft px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-fg">{ROLE_LABEL[player.role]}</span>
                        {player.category && (
                          <span className="rounded-md bg-surface-3 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">Cat {player.category}</span>
                        )}
                        {player.nationality && (
                          <span className="rounded-md bg-surface-3 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-fg-muted">{player.nationality}</span>
                        )}
                      </div>
                      <h2 className="mt-1.5 font-display text-3xl font-bold uppercase leading-none [overflow-wrap:anywhere] sm:text-4xl">{player.name}</h2>
                      <dl className="mt-3 grid grid-cols-4 gap-1.5">
                        {[
                          ["Base", compactInr(player.basePrice)],
                          ["Matches", player.matches || "—"],
                          ["Bat", player.battingAvg || "—"],
                          ["Bowl", player.bowlingAvg || "—"],
                        ].map(([k, v]) => (
                          <div key={String(k)} className="rounded-lg bg-canvas/60 px-2 py-1.5">
                            <dt className="truncate text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">{k}</dt>
                            <dd className="truncate font-mono text-sm font-semibold text-fg">{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  </div>

                  {/* Bid */}
                  <div
                    className={cn(
                      "rounded-2xl border p-4 sm:p-5",
                      player.status === "sold" ? "border-success/50 bg-success-soft" : "border-line bg-canvas/70 backdrop-blur",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p
                        className={cn(
                          "text-[11px] font-bold uppercase tracking-[0.16em]",
                          player.status === "sold" ? "text-success-soft-fg" : top ? "text-primary-soft-fg" : "text-fg-subtle",
                        )}
                      >
                        {player.status === "sold"
                          ? "Sold"
                          : player.status === "unsold"
                            ? "Unsold"
                            : player.status === "deferred"
                              ? "Deferred"
                              : top
                                ? "Current bid"
                                : "Opening price"}
                      </p>
                      {lotBids.length > 0 && (
                        <span className="text-[11px] text-fg-subtle">
                          {lotBids.length} bid{lotBids.length === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-display text-5xl font-bold tabular-nums leading-none sm:text-6xl xl:text-7xl">{inr(top?.amount ?? player.basePrice)}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {leader ? (
                        <span className="inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-bold text-white shadow-sm" style={{ background: leader.color }}>
                          <i className="ri-arrow-up-line" aria-hidden />
                          {leader.name}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-1.5 text-sm text-fg-muted">Waiting for the first bid</span>
                      )}
                      {onBlock && next != null && (
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-2 px-3 py-1.5 text-sm text-fg-muted">
                          Next <b className="font-mono font-semibold text-fg">{inr(next)}</b>
                          {step != null && <span className="text-xs text-fg-subtle">(+{compactInr(step)})</span>}
                        </span>
                      )}
                    </div>
                    {player.status === "sold" && <p className="mt-2 text-sm text-fg-muted">Recorded. Undo stays available until you call the next player.</p>}
                    {lotBids.length > 1 && (
                      <ol className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3" aria-label="Bids on this player">
                        {lotBids.slice(1, 6).map((b) => {
                          const t = auction.teams.find((x) => x.id === b.teamId);
                          return (
                            <li key={b.id} className="inline-flex items-center gap-1.5 rounded-md bg-surface-2/80 px-2 py-1 text-[11px] text-fg-muted">
                              <span className="h-2 w-2 rounded-full" style={{ background: t?.color }} aria-hidden />
                              {t?.shortName} <span className="font-mono">{compactInr(b.amount)}</span>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Teams: one key or tap each. Disabled tiles say why. */}
            <section aria-labelledby="bid-heading">
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <h3 id="bid-heading" className="text-xs font-bold uppercase tracking-[0.14em] text-fg-subtle">
                  Tap a team to bid {onBlock && next != null && <span className="normal-case tracking-normal text-fg-muted">· {inr(next)}</span>}
                </h3>
                <span className="hidden text-xs text-fg-subtle sm:inline">
                  or press <kbd className="rounded border border-line bg-surface-2 px-1 font-mono">1</kbd>–
                  <kbd className="rounded border border-line bg-surface-2 px-1 font-mono">{Math.min(9, auction.teams.length)}</kbd>
                </span>
              </div>
              <ul className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
                {auction.teams.map((team, index) => {
                  const state = bidState(team.id);
                  const leading = top?.teamId === team.id;
                  const remaining = teamRemaining(auction, team.id);
                  const budget = teamBudget(auction, team);
                  const pct = budget > 0 ? Math.max(0, Math.min(100, (remaining / budget) * 100)) : 0;
                  const squad = squadOf(auction, team.id).length;
                  // Looks stay put while a request is in flight; only the click is blocked.
                  const can = live && state.ok;
                  const enabled = can && !busy;
                  const footer = leading
                    ? "Leading"
                    : state.ok && next != null
                      ? `Bid ${compactInr(next)}`
                      : state.reason === "Waiting for a player"
                        ? "—"
                        : team.maxBid != null && next != null && next > team.maxBid && squad < auction.rules.maxSquad
                          ? `Max ${compactInr(team.maxBid)}`
                          : (state.reason ?? "—");
                  return (
                    <li key={team.id}>
                      <button
                        type="button"
                        disabled={!enabled}
                        onClick={() => bid(team.id)}
                        aria-label={`${team.name}: ${state.ok && next != null ? `bid ${inr(next)}` : state.reason}`}
                        className={cn(
                          "group relative flex w-full flex-col overflow-hidden rounded-xl border text-left transition-all disabled:cursor-not-allowed",
                          leading
                            ? "border-success bg-success-soft ring-2 ring-success/40"
                            : can
                              ? "border-line bg-surface hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lg active:translate-y-0"
                              : "border-line bg-surface opacity-55",
                        )}
                      >
                        <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: team.color }} aria-hidden />
                        <span className="flex items-center gap-2 pl-4 pr-3 pt-3">
                          {index < 9 && (
                            <kbd className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md border border-line bg-canvas font-mono text-xs text-fg-muted">
                              {index + 1}
                            </kbd>
                          )}
                          <span className="min-w-0 flex-1 truncate font-display text-2xl font-bold leading-none">{team.shortName}</span>
                          <span
                            className="flex flex-shrink-0 items-center gap-1 font-mono text-[11px] text-fg-muted"
                            title={`${squad} players · minimum ${auction.rules.minSquad}, maximum ${auction.rules.maxSquad}`}
                          >
                            <i className="ri-user-3-line" aria-hidden />
                            {squad}/{auction.rules.maxSquad}
                          </span>
                        </span>
                        <span className="truncate pl-4 pr-3 text-[11px] text-fg-subtle">{team.name}</span>
                        <span className="mt-2.5 flex items-baseline justify-between pl-4 pr-3 text-xs">
                          <span className="text-fg-subtle">Purse</span>
                          <span className={cn("font-mono font-semibold", pct < 20 ? "text-warning-soft-fg" : "text-fg")}>{compactInr(remaining)}</span>
                        </span>
                        <span className="mx-3 ml-4 mt-1 h-1.5 overflow-hidden rounded-full bg-canvas" aria-hidden>
                          <span className={cn("block h-full rounded-full", pct < 20 ? "bg-warning" : "bg-accent")} style={{ width: `${pct}%` }} />
                        </span>
                        <span
                          className={cn(
                            "mt-3 flex items-center justify-center gap-1.5 py-2 text-sm font-bold",
                            leading ? "bg-success text-white" : can ? "text-white" : "bg-canvas text-warning-soft-fg",
                          )}
                          style={!leading && can ? { background: `color-mix(in srgb, ${team.color} 75%, black)` } : undefined}
                          title={state.reason ?? undefined}
                        >
                          {leading ? <i className="ri-trophy-line" aria-hidden /> : can ? <i className="ri-add-line" aria-hidden /> : null}
                          <span className="truncate">{footer}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>

            {/* Lot actions. Pinned to the bottom on phones so they stay in thumb reach. */}
            <section
              aria-label="Close the lot"
              className="sticky bottom-0 z-10 -mx-4 flex flex-wrap gap-2 border-t border-line bg-canvas/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:mx-0 sm:rounded-card sm:border sm:bg-surface sm:p-2.5 sm:backdrop-blur-none"
            >
              {onBlock ? (
                <>
                  <Button
                    className="min-h-14 min-w-0 flex-[2_1_14rem] bg-success text-base font-bold text-white hover:bg-success/90 disabled:bg-surface-2 disabled:text-fg-subtle"
                    disabled={busy || !live || !top}
                    onClick={() => setConfirm("sell")}
                  >
                    <i className="ri-hammer-line text-lg" aria-hidden />
                    <span className="min-w-0 truncate">{top && leader ? `SOLD to ${leader.shortName} · ${inr(top.amount)}` : "Sell (needs a bid)"}</span>
                    <kbd className="ml-1.5 hidden font-mono text-[11px] opacity-70 sm:inline">S</kbd>
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-14 flex-1"
                    disabled={busy || !live || !!top}
                    title={top ? "Only when nobody has bid. Undo the bids or sell." : undefined}
                    onClick={() => setConfirm("unsold")}
                  >
                    <i className="ri-close-circle-line" aria-hidden /> Unsold <kbd className="ml-1 hidden font-mono text-[11px] text-fg-subtle sm:inline">U</kbd>
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-14 flex-1"
                    disabled={busy || !live || !!top}
                    title={top ? "Only when nobody has bid." : "Move to the end; bring back later."}
                    onClick={() => run(() => auctionService.defer(auction.id))}
                  >
                    <i className="ri-skip-forward-line" aria-hidden /> Defer <kbd className="ml-1 hidden font-mono text-[11px] text-fg-subtle sm:inline">D</kbd>
                  </Button>
                </>
              ) : (
                player &&
                player.status !== "withdrawn" &&
                waiting.length > 0 && (
                  <Button className="min-h-14 min-w-0 flex-[2_1_14rem] text-base font-bold" disabled={busy || !live} onClick={() => run(() => auctionService.presentNext(auction.id))}>
                    <i className="ri-user-received-2-line text-lg" aria-hidden />
                    <span className="min-w-0 truncate">Next player: {waiting[0].name}</span>
                    <kbd className="ml-1.5 hidden font-mono text-[11px] opacity-70 sm:inline">N</kbd>
                  </Button>
                )
              )}
              {running && (
                <Button
                  variant="ghost"
                  className="min-h-14 flex-1 border border-dashed border-line-strong"
                  disabled={busy || !lastEvent}
                  title={lastEvent ? `Undo: ${lastEvent.message}` : undefined}
                  onClick={() => setConfirm("undo")}
                >
                  <span className="flex min-w-0 flex-col items-center leading-tight">
                    <span className="flex items-center gap-1">
                      <i className="ri-arrow-go-back-line" aria-hidden /> Undo <kbd className="ml-1 hidden font-mono text-[11px] text-fg-subtle sm:inline">Z</kbd>
                    </span>
                    {lastEvent && <span className="max-w-[14rem] truncate text-[11px] font-normal text-fg-subtle">{lastEvent.message}</span>}
                  </span>
                </Button>
              )}
            </section>
          </div>

          <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
            {/* The stream, changed beside the bid buttons: no dialog over the console. */}
            <OnAirPanel auctionId={auction.id} teams={auction.teams} onLinks={() => setStreamOpen(true)} />

            <section className="overflow-hidden rounded-card border border-line bg-surface">
              <div className="grid grid-cols-3 border-b border-line" role="tablist" aria-label="Auction details">
                {(
                  [
                    ["purse", "Purses"],
                    ["next", `Up next${waiting.length ? ` · ${waiting.length}` : ""}`],
                    ["log", "Activity"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={sideTab === key}
                    onClick={() => setSideTab(key)}
                    className={cn(
                      "border-b-2 py-2.5 text-xs font-semibold transition-colors",
                      sideTab === key ? "border-primary text-fg" : "border-transparent text-fg-subtle hover:text-fg",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="max-h-[22rem] overflow-auto p-4" role="tabpanel">
                {sideTab === "purse" && (
                  <ul className="space-y-3">
                    {raceTeams.map(({ team, left, budget }) => {
                      const pct = budget > 0 ? Math.max(0, Math.min(100, (left / budget) * 100)) : 0;
                      return (
                        <li key={team.id} className="text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="h-2.5 w-2.5 flex-shrink-0 rounded-sm" style={{ background: team.color }} aria-hidden />
                              <span className="truncate font-display text-base font-bold">{team.shortName}</span>
                              <span className="font-mono text-[11px] text-fg-subtle">
                                {squadOf(auction, team.id).length}/{auction.rules.maxSquad}
                              </span>
                            </span>
                            <span className="font-mono font-semibold text-fg">{compactInr(left)}</span>
                          </div>
                          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-canvas" aria-hidden>
                            <span className={cn("block h-full rounded-full", pct < 20 ? "bg-warning" : "bg-accent")} style={{ width: `${pct}%` }} />
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {sideTab === "next" &&
                  (waiting.length === 0 ? (
                    <p className="text-sm text-fg-muted">
                      Queue is empty.
                      {deferred.length > 0 && ` ${deferred.length} deferred.`}
                    </p>
                  ) : (
                    <ol className="space-y-1">
                      {waiting.slice(0, 12).map((p, i) => (
                        <li key={p.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2">
                          <span className="w-4 text-right font-mono text-[11px] text-fg-subtle">{i + 1}</span>
                          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center overflow-hidden rounded-md bg-well text-[10px] font-bold">
                            {p.photoUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={p.photoUrl} alt="" className="h-full w-full object-cover" />
                            ) : (
                              initialsOf(p.name)
                            )}
                          </span>
                          <span className="min-w-0 flex-1 truncate">{p.name}</span>
                          <span className="shrink-0 text-[11px] text-fg-subtle">
                            {ROLE_LABEL[p.role]} · {compactInr(p.basePrice)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  ))}
                {sideTab === "log" && (
                  <ol className="space-y-2 text-sm">
                    {[...auction.events]
                      .reverse()
                      .slice(0, 20)
                      .map((event) => (
                        <li key={event.id} className={cn("border-l-2 pl-2.5", event.reverted ? "border-line text-fg-subtle line-through" : "border-line-strong text-fg-muted")}>
                          {event.message}
                        </li>
                      ))}
                  </ol>
                )}
              </div>
            </section>
            <p className="hidden text-xs leading-relaxed text-fg-subtle lg:block">
              Keys: <b className="font-mono text-fg-muted">1–9</b> bid · <b className="font-mono text-fg-muted">S</b> sell · <b className="font-mono text-fg-muted">U</b> unsold ·{" "}
              <b className="font-mono text-fg-muted">D</b> defer · <b className="font-mono text-fg-muted">N</b> next · <b className="font-mono text-fg-muted">Z</b> undo ·{" "}
              <b className="font-mono text-fg-muted">P</b> pause
            </p>
          </aside>
        </div>
      </main>

      <ConfirmDialog
        open={confirm === "sell"}
        title={leader && top ? `Sell to ${leader.name} for ${inr(top.amount)}?` : "Sell this player?"}
        body={top ? "Undo stays available until you call the next player." : "Accept a bid first."}
        confirmLabel="Confirm sale"
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void run(() => auctionService.sell(auction.id));
        }}
      />
      <ConfirmDialog
        open={confirm === "unsold"}
        title="Mark this player unsold?"
        body="Nobody bid. You can reopen them later from Players."
        confirmLabel="Mark unsold"
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void run(() => auctionService.unsold(auction.id));
        }}
      />
      <ConfirmDialog
        open={confirm === "undo"}
        title="Undo the last action?"
        body={lastEvent ? `This reverses: ${lastEvent.message} The audit log keeps a record.` : "Nothing to undo."}
        confirmLabel="Undo"
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void run(() => auctionService.undo(auction.id));
        }}
      />
      <ConfirmDialog
        open={confirm === "end"}
        title={short.length ? "End with short squads?" : "End the auction?"}
        body={
          (short.length ? `Below the minimum squad: ${short.join(", ")}. Results will flag them. ` : "") +
          "This locks the results." +
          (auction.tournamentId ? " Teams and squads will then be added to the linked tournament." : "")
        }
        confirmLabel="End auction"
        danger
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          setConfirm(null);
          void run(() => auctionService.complete(auction.id));
        }}
      />
      <Modal
        open={confirm === "finish"}
        onClose={() => setConfirm(null)}
        title="Before you end"
        size="sm"
        footer={
          <Button variant="ghost" onClick={() => setConfirm(null)}>
            Keep going
          </Button>
        }
      >
        <div className="space-y-3 text-sm text-fg-muted">
          {onBlock ? (
            <p>
              <b className="text-fg">{player?.name}</b> is still on the block. Sell, mark unsold or defer them first.
            </p>
          ) : (
            <>
              <p>
                {waiting.length > 0 && `${waiting.length} player${waiting.length === 1 ? " hasn't" : "s haven't"} been called yet. `}
                {deferred.length > 0 && `${deferred.length} player${deferred.length === 1 ? " was" : "s were"} deferred. `}
                The auction can only end once everyone is sold, unsold or withdrawn.
              </p>
              <div className="flex flex-col gap-2">
                {deferred.length > 0 && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setConfirm(null);
                      void bringBackDeferred();
                    }}
                  >
                    Bring back {deferred.length} deferred and keep going
                  </Button>
                )}
                <Button
                  variant="danger"
                  disabled={busy}
                  onClick={() => {
                    setConfirm(null);
                    void withdrawRestAndEnd();
                  }}
                >
                  Withdraw the {waiting.length + deferred.length} remaining and end
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>
      <PendingStartDialog
        message={pendingStart}
        onClose={() => setPendingStart(null)}
        onChoose={(pending) => {
          setPendingStart(null);
          void run(() => auctionService.start(auction.id, pending));
        }}
      />
      {streamOpen && <StreamLinkDialog auctionId={auction.id} teams={auction.teams} controls={false} onClose={() => setStreamOpen(false)} />}
    </>
  );
}
