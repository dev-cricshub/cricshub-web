"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AppHeader } from "@/app/components/layout/AppHeader";
import { AuctionStatusBadge, ConfirmDialog, PendingStartDialog } from "@/app/components/auction/chrome";
import { StreamLinkDialog } from "@/app/components/auction/StreamLink";
import { Alert, Button, Modal, useToast, cn } from "@/app/components/ui";
import {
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
              <i className="ri-live-line" aria-hidden /> <span className="hidden sm:inline">Stream overlay</span>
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
        {/* Status strip: where the auction is, and the controls that change its state. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex min-w-0 items-center gap-2 sm:hidden">
            <span className="truncate font-semibold">{auction.name}</span>
          </div>
          <AuctionStatusBadge status={auction.status} />
          {running && <span className="font-mono text-sm tabular-nums text-fg-muted">{elapsedLabel(auction, now)}</span>}
          <div className="flex min-w-[180px] flex-1 items-center gap-2.5">
            <span className="whitespace-nowrap font-mono text-xs text-fg-muted">
              Lot {Math.max(lot, 1)} of {pool}
            </span>
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-line" aria-hidden>
              <span className="block h-full rounded-full bg-primary" style={{ width: `${pool ? ((sold + unsold) / pool) * 100 : 0}%` }} />
            </span>
            <span className="hidden whitespace-nowrap text-xs text-fg-subtle md:inline">
              {sold} sold · {unsold} unsold{deferred.length ? ` · ${deferred.length} deferred` : ""}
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
                Pause <kbd className="ml-1 font-mono text-[11px] text-fg-subtle">P</kbd>
              </Button>
            )}
            {auction.status === "paused" && (
              <Button size="sm" disabled={busy} onClick={() => run(() => auctionService.resume(auction.id))}>
                Resume <kbd className="ml-1 font-mono text-[11px] opacity-70">P</kbd>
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

        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="flex min-w-0 flex-col gap-4">
            {/* The lot: who is up and, above all, the money. */}
            {!player || player.status === "withdrawn" ? (
              <section className="rounded-card border border-line bg-surface px-5 py-10 text-center">
                <p className="font-display text-2xl font-bold uppercase">No player on the block</p>
                <p className="mt-2 text-sm text-fg-muted">
                  {waiting.length
                    ? `${waiting.length} waiting. Next up: ${waiting[0].name}.`
                    : deferred.length
                      ? `Queue is empty. ${deferred.length} deferred player${deferred.length === 1 ? "" : "s"} can come back.`
                      : "Everyone has been through the block. End the auction when you're ready."}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {waiting.length > 0 ? (
                    <Button disabled={busy || !live} onClick={() => run(() => auctionService.presentNext(auction.id))}>
                      Next player <kbd className="ml-1 font-mono text-[11px] opacity-70">N</kbd>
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
              <section aria-label="On the block" className="grid gap-4 rounded-card border border-line bg-surface p-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className="flex h-14 w-14 flex-shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-accent bg-well font-display text-xl font-bold">
                    {player.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={player.photoUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      player.name
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((w) => w[0])
                        .join("")
                        .toUpperCase()
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fg-subtle">
                      {[ROLE_LABEL[player.role], player.category && `Cat ${player.category}`, player.nationality].filter(Boolean).join(" · ")}
                    </p>
                    <h2 className="font-display text-2xl font-bold uppercase leading-none [overflow-wrap:anywhere] sm:text-3xl">{player.name}</h2>
                    <p className="mt-1 text-xs text-fg-muted">
                      Base {inr(player.basePrice)} · {player.matches} matches · bat {player.battingAvg} · bowl {player.bowlingAvg}
                    </p>
                  </div>
                </div>
                <div
                  className={cn(
                    "rounded-xl border px-4 py-3",
                    player.status === "sold" ? "border-success/40 bg-success-soft" : "border-line-accent bg-primary-soft",
                  )}
                >
                  <p className={cn("text-[11px] font-bold uppercase tracking-[0.14em]", player.status === "sold" ? "text-success-soft-fg" : "text-primary-soft-fg")}>
                    {player.status === "sold" ? "Sold" : player.status === "unsold" ? "Unsold" : player.status === "deferred" ? "Deferred" : top ? "Current bid" : "Opening price"}
                  </p>
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-display text-5xl font-bold tabular-nums leading-none sm:text-6xl">{inr(top?.amount ?? player.basePrice)}</span>
                    <span className="inline-flex items-center gap-2 rounded-lg bg-canvas/60 px-2.5 py-1 text-sm font-semibold">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: leader?.color ?? "rgb(var(--line-strong))" }} aria-hidden />
                      {leader?.name ?? "No bid yet"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-fg-muted">
                    {player.status === "sold"
                      ? "Recorded. Undo stays available until you call the next player."
                      : onBlock && next != null
                        ? `Next bid ${inr(next)}`
                        : "Lot closed."}
                  </p>
                </div>
              </section>
            )}

            {/* Teams: one key or tap each. Disabled buttons say why. */}
            <section aria-labelledby="bid-heading">
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <h3 id="bid-heading" className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">
                  Bid for a team
                </h3>
                <span className="hidden text-xs text-fg-subtle sm:inline">Keys 1–{Math.min(9, auction.teams.length)} or tap</span>
              </div>
              <ul className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-4">
                {auction.teams.map((team, index) => {
                  const state = bidState(team.id);
                  const leading = top?.teamId === team.id;
                  const remaining = teamRemaining(auction, team.id);
                  const budget = teamBudget(auction, team);
                  const pct = budget > 0 ? Math.max(0, Math.min(100, (remaining / budget) * 100)) : 0;
                  const squad = squadOf(auction, team.id).length;
                  const enabled = live && state.ok && !busy;
                  return (
                    <li key={team.id}>
                      <button
                        type="button"
                        disabled={!enabled}
                        onClick={() => bid(team.id)}
                        aria-label={`${team.name}: ${state.ok && next != null ? `bid ${inr(next)}` : state.reason}`}
                        className={cn(
                          "flex w-full flex-col gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors disabled:cursor-not-allowed",
                          leading
                            ? "border-success/60 bg-success-soft"
                            : enabled
                              ? "border-line-accent bg-surface-2 hover:border-primary hover:bg-primary-soft"
                              : "border-line bg-canvas opacity-60",
                        )}
                      >
                        <span className="flex w-full items-center gap-2">
                          {index < 9 && (
                            <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md font-mono text-xs text-white" style={{ background: team.color }}>
                              {index + 1}
                            </span>
                          )}
                          <span className="min-w-0 flex-1 truncate font-display text-xl font-bold leading-none">{team.shortName}</span>
                          <span className="flex-shrink-0 font-mono text-[11px] text-fg-muted" title={`${squad} players · minimum ${auction.rules.minSquad}, maximum ${auction.rules.maxSquad}`}>
                            {squad}/{auction.rules.maxSquad}
                          </span>
                        </span>
                        <span className="h-1 w-full overflow-hidden rounded-full bg-line" aria-hidden>
                          <span className={cn("block h-full rounded-full", pct < 20 ? "bg-warning" : "bg-accent")} style={{ width: `${pct}%` }} />
                        </span>
                        <span className="flex w-full items-baseline justify-between gap-2 text-xs">
                          <span className="font-mono text-fg-muted">{compactInr(remaining)} left</span>
                          <span
                            className={cn(
                              "truncate font-semibold",
                              leading ? "text-success-soft-fg" : state.ok ? "text-primary-soft-fg" : "text-warning-soft-fg",
                            )}
                            title={state.reason ?? undefined}
                          >
                            {leading
                              ? "Leading"
                              : state.ok && next != null
                                ? `Bid ${compactInr(next)}`
                                : state.reason === "Waiting for a player"
                                  ? "—"
                                  : team.maxBid != null && next != null && next > team.maxBid && squad < auction.rules.maxSquad
                                    ? `Max ${compactInr(team.maxBid)}`
                                    : (state.reason ?? "—")}
                          </span>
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
              className="sticky bottom-0 z-10 -mx-4 flex flex-wrap gap-2 border-t border-line bg-canvas/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none"
            >
              {onBlock ? (
                <>
                  <Button
                    className="min-h-12 min-w-0 flex-[2_1_14rem] text-base font-bold"
                    disabled={busy || !live || !top}
                    onClick={() => setConfirm("sell")}
                  >
                    <span className="min-w-0 truncate">{top && leader ? `Sell to ${leader.shortName} · ${inr(top.amount)}` : "Sell (needs a bid)"}</span>
                    <kbd className="ml-1.5 hidden font-mono text-[11px] opacity-70 sm:inline">S</kbd>
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-12 flex-1"
                    disabled={busy || !live || !!top}
                    title={top ? "Only when nobody has bid. Undo the bids or sell." : undefined}
                    onClick={() => setConfirm("unsold")}
                  >
                    Unsold <kbd className="ml-1 hidden font-mono text-[11px] text-fg-subtle sm:inline">U</kbd>
                  </Button>
                  <Button
                    variant="outline"
                    className="min-h-12 flex-1"
                    disabled={busy || !live || !!top}
                    title={top ? "Only when nobody has bid." : "Move to the end; bring back later."}
                    onClick={() => run(() => auctionService.defer(auction.id))}
                  >
                    Defer <kbd className="ml-1 hidden font-mono text-[11px] text-fg-subtle sm:inline">D</kbd>
                  </Button>
                </>
              ) : (
                player &&
                player.status !== "withdrawn" &&
                waiting.length > 0 && (
                  <Button className="min-h-12 min-w-0 flex-[2_1_14rem] text-base font-bold" disabled={busy || !live} onClick={() => run(() => auctionService.presentNext(auction.id))}>
                    <span className="min-w-0 truncate">Next player: {waiting[0].name}</span>
                    <kbd className="ml-1.5 hidden font-mono text-[11px] opacity-70 sm:inline">N</kbd>
                  </Button>
                )
              )}
              {running && (
                <Button
                  variant="ghost"
                  className="min-h-12 flex-1 border border-dashed border-line-strong"
                  disabled={busy || !lastEvent}
                  title={lastEvent ? `Undo: ${lastEvent.message}` : undefined}
                  onClick={() => setConfirm("undo")}
                >
                  <span className="flex min-w-0 flex-col items-center leading-tight">
                    <span>
                      Undo <kbd className="ml-1 hidden font-mono text-[11px] text-fg-subtle sm:inline">Z</kbd>
                    </span>
                    {lastEvent && <span className="max-w-[16rem] truncate text-[11px] font-normal text-fg-subtle">{lastEvent.message}</span>}
                  </span>
                </Button>
              )}
            </section>
          </div>

          <aside className="flex min-w-0 flex-col gap-4">
            <section className="rounded-card border border-line bg-surface p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">Purse left</h2>
              <ul className="mt-3 space-y-2">
                {raceTeams.map(({ team, left, budget }) => {
                  const pct = budget > 0 ? Math.max(0, Math.min(100, (left / budget) * 100)) : 0;
                  return (
                    <li key={team.id} className="grid grid-cols-[3rem_minmax(0,1fr)_4.5rem] items-center gap-2 text-xs">
                      <span className="truncate font-display text-base font-bold">{team.shortName}</span>
                      <span className="h-2 overflow-hidden rounded-full bg-line" aria-hidden>
                        <span className={cn("block h-full rounded-full", pct < 20 ? "bg-warning" : "bg-accent")} style={{ width: `${pct}%` }} />
                      </span>
                      <span className="text-right font-mono text-fg-lead">{compactInr(left)}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
            <section className="rounded-card border border-line bg-surface p-4">
              <div className="flex items-baseline justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">Up next</h2>
                <span className="text-xs text-fg-subtle">{waiting.length} waiting</span>
              </div>
              {waiting.length === 0 ? (
                <p className="mt-2 text-sm text-fg-muted">
                  Queue is empty.
                  {deferred.length > 0 && ` ${deferred.length} deferred.`}
                </p>
              ) : (
                <ol className="mt-2 space-y-2 text-sm">
                  {waiting.slice(0, 5).map((p) => (
                    <li key={p.id} className="flex justify-between gap-2">
                      <span className="truncate">{p.name}</span>
                      <span className="shrink-0 text-fg-subtle">
                        {ROLE_LABEL[p.role]} · {compactInr(p.basePrice)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <section className="rounded-card border border-line bg-surface p-4">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">Recent activity</h2>
              <ol className="mt-2 max-h-64 space-y-1.5 overflow-auto text-sm">
                {[...auction.events]
                  .reverse()
                  .slice(0, 10)
                  .map((event) => (
                    <li key={event.id} className={event.reverted ? "text-fg-subtle line-through" : "text-fg-muted"}>
                      {event.message}
                    </li>
                  ))}
              </ol>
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
      {streamOpen && <StreamLinkDialog auctionId={auction.id} teams={auction.teams} onClose={() => setStreamOpen(false)} />}
    </>
  );
}
