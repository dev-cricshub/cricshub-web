"use client";

import { AppHeader } from "@/app/components/layout/AppHeader";
import { AuctionStatusBadge, AuctionSubnav, PlayerStateBadge } from "@/app/components/auction/chrome";
import { Alert, Badge, cn } from "@/app/components/ui";
import { activeBids, auctionHighlights, highestBid, playerById, queue, squadOf, teamBudget, teamById, teamRemaining, teamSpent } from "@/lib/auction/engine";
import type { AuctionHighlightKind } from "@/lib/auction/engine";
import { inr } from "@/lib/auction/format";
import type { Auction, AuctionPlayer } from "@/lib/auction/types";
import { REGISTRATION_STATUS_LABEL, ROLE_LABEL } from "@/lib/auction/types";

function compactInr(n: number): string {
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(n % 10_000_000 ? 2 : 0)}Cr`;
  if (n >= 100_000) return `₹${(n / 100_000).toFixed(n % 100_000 ? 1 : 0)}L`;
  if (n >= 1_000) return `₹${Math.round(n / 1_000)}K`;
  return `₹${n}`;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

/** Everything both views need, derived once. */
function room(auction: Auction) {
  const player = auction.players.find((p) => p.id === auction.currentPlayerId) ?? null;
  const top = player ? highestBid(auction, player.id) : undefined;
  const leader = auction.teams.find((t) => t.id === top?.teamId);
  // Most recent sale first: a sale closes on its winning bid, so order by that bid's time (queue order is not sale order).
  const soldAt = (id: string) => highestBid(auction, id)?.at ?? "";
  const recentSold = auction.players
    .filter((p) => p.status === "sold")
    .sort((a, b) => soldAt(b.id).localeCompare(soldAt(a.id)))
    .slice(0, 5);
  const ticker = player ? activeBids(auction, player.id).slice(-6).reverse() : [];
  const teamShort = (id: string | null | undefined) => auction.teams.find((t) => t.id === id)?.shortName ?? "—";
  const teams = auction.teams.map((t) => {
    const left = teamRemaining(auction, t.id);
    const budget = teamBudget(auction, t);
    return { team: t, left, pct: budget > 0 ? Math.max(0, Math.min(100, (left / budget) * 100)) : 0, squad: squadOf(auction, t.id).length };
  });
  const pool = auction.players.filter((p) => p.status !== "withdrawn").length;
  const done = auction.players.filter((p) => p.status === "sold" || p.status === "unsold").length;
  return { player, top, leader, recentSold, ticker, teamShort, teams, pool, done };
}

function PlayerAvatar({ player, className }: { player: AuctionPlayer; className?: string }) {
  return (
    <span className={cn("flex flex-shrink-0 items-center justify-center overflow-hidden border-2 border-accent bg-well font-display font-bold", className)}>
      {player.photoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={player.photoUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        initials(player.name)
      )}
    </span>
  );
}

/**
 * Read-only room view. Bidding stays with the auctioneer. Registered players also see their own lot.
 * `onAir`: the spectator layout inside a video (OBS/vMix), without site header, links or sign-in hints.
 */
export function Watch({ auction, bigScreen = false, onAir = false }: { auction: Auction; bigScreen?: boolean; onAir?: boolean }) {
  return bigScreen ? <BigScreen auction={auction} /> : <Spectator auction={auction} onAir={onAir} />;
}

function Spectator({ auction, onAir }: { auction: Auction; onAir: boolean }) {
  if (auction.status === "completed") return <CompletedSpectator auction={auction} onAir={onAir} />;
  const { player, top, leader, recentSold, ticker, teamShort, teams, pool, done } = room(auction);
  const me = auction.myPlayerId ? auction.players.find((p) => p.id === auction.myPlayerId) : undefined;
  const myTurn = !!me && me.id === auction.currentPlayerId && me.status === "in_auction";
  const myPlace = me && me.status === "available" ? queue(auction).findIndex((p) => p.id === me.id) : -1;
  const sold = player?.status === "sold";

  return (
    <>
      {!onAir && <AppHeader context="Spectator" />}
      <main className="container-page space-y-5 py-6 sm:py-10">
        <AuctionSubnav auction={auction} links={!onAir} />

        {myTurn ? (
          <Alert tone="success" icon="ri-hand-heart-line" title="You're up!">
            Teams are bidding for you now.
          </Alert>
        ) : me ? (
          <Alert tone="info" title={me.status === "sold" ? `Sold to ${teamShort(me.soldToTeamId)} for ${inr(me.soldPrice ?? 0)}` : "You're in this auction"}>
            {me.status === "available" && myPlace >= 0
              ? myPlace === 0
                ? "You're next in the queue."
                : `${myPlace} player${myPlace === 1 ? "" : "s"} before you.`
              : me.status === "unsold"
                ? "You went unsold this round. The auctioneer may bring you back."
                : me.status === "sold"
                  ? "Congratulations! Your team will be in touch."
                  : null}
          </Alert>
        ) : auction.myRegistrationStatus ? (
          <Alert
            tone={auction.myRegistrationStatus === "rejected" ? "warning" : "info"}
            title={`Registration: ${REGISTRATION_STATUS_LABEL[auction.myRegistrationStatus]}`}
          >
            {auction.myRegistrationStatus === "pending"
              ? "The organiser hasn't decided yet."
              : auction.myRegistrationStatus === "waitlisted"
                ? "You'll move into the pool if a place opens up."
                : null}
          </Alert>
        ) : onAir ? null : (
          <p className="text-sm text-fg-muted">
            You're watching live. Only the auctioneer can take bids or sell.
            {auction.visibility === "private" ? " This auction is private." : " Anyone signed in to CricsHub can watch with this link."}
          </p>
        )}

        <section className={cn("rounded-card border bg-surface p-4 sm:p-5", myTurn ? "border-primary" : sold ? "border-success/50" : "border-line")}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AuctionStatusBadge status={auction.status} />
              {pool > 0 && (
                <span className="font-mono text-xs text-fg-subtle">
                  {done}/{pool} done
                </span>
              )}
            </div>
            {player && <PlayerStateBadge status={player.status} />}
          </div>
          {player ? (
            <div className="mt-4 flex min-w-0 items-start gap-4">
              <PlayerAvatar player={player} className="h-16 w-16 rounded-xl text-2xl sm:h-20 sm:w-20" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-fg-subtle">
                  {[ROLE_LABEL[player.role], player.category && `Cat ${player.category}`].filter(Boolean).join(" · ")}
                </p>
                <h2 className="mt-1 font-display text-3xl font-bold uppercase leading-none [overflow-wrap:anywhere] sm:text-4xl">{player.name}</h2>
                <p className={cn("mt-3 text-xs font-semibold uppercase tracking-wider", sold ? "text-success-soft-fg" : "text-primary-soft-fg")}>
                  {sold ? "Sold for" : top ? "Current bid" : "Opening price"}
                </p>
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className="font-display text-4xl font-bold tabular-nums leading-none sm:text-5xl">{inr(top?.amount ?? player.basePrice)}</p>
                  {leader && (
                    <span className="inline-flex items-center rounded-md px-2 py-0.5 text-sm font-bold text-white" style={{ background: leader.color }}>
                      {leader.shortName}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-lg text-fg">Waiting for the next player.</p>
          )}
          {ticker.length > 0 && (
            <ol className="mt-4 flex flex-wrap gap-2" aria-label="Recent bids" aria-live="polite">
              {ticker.map((bid, i) => (
                <li key={bid.id}>
                  <Badge tone={i === 0 ? "primary" : "outline"}>
                    {teamShort(bid.teamId)} {compactInr(bid.amount)}
                  </Badge>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
          <section>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">Teams · purse left</h2>
            <ul className="mt-2 divide-y divide-line rounded-card border border-line bg-surface">
              {teams.map(({ team, left, pct, squad }) => (
                <li key={team.id} className="flex flex-col gap-1.5 px-3 py-2.5 text-sm">
                  <span className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: team.color }} aria-hidden />
                      <span className="truncate">{team.name}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-fg-muted">
                      {squad}/{auction.rules.maxSquad} · {compactInr(left)}
                    </span>
                  </span>
                  <span className="h-1 overflow-hidden rounded-full bg-line" aria-hidden>
                    <span className={cn("block h-full rounded-full", pct < 20 ? "bg-warning" : "bg-accent")} style={{ width: `${pct}%` }} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">Latest sales</h2>
            {recentSold.length === 0 ? (
              <p className="mt-2 text-sm text-fg-muted">No sales yet.</p>
            ) : (
              <ul className="mt-2 space-y-2 text-sm">
                {recentSold.map((p) => (
                  <li key={p.id} className="flex justify-between gap-3">
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      {p.name} <span className="text-fg-subtle">→ {teamShort(p.soldToTeamId)}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-fg-muted">{inr(p.soldPrice ?? 0)}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-xs text-fg-subtle">{queue(auction).length} players still waiting.</p>
          </section>
        </div>
      </main>
    </>
  );
}

/** Spectator view once the auction has ended: the overall results, not a lot that no longer exists. */
function CompletedSpectator({ auction, onAir }: { auction: Auction; onAir: boolean }) {
  const sold = auction.players.filter((p) => p.status === "sold");
  const unsold = auction.players.filter((p) => p.status === "unsold");
  const total = sold.reduce((sum, p) => sum + (p.soldPrice ?? 0), 0);
  const highlights = auctionHighlights(auction);

  return (
    <>
      {!onAir && <AppHeader context="Results" />}
      <main className="container-page space-y-6 py-6 sm:py-10">
        <AuctionSubnav auction={auction} links={!onAir} />

        <div className="rounded-card border border-line bg-surface p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-fg-subtle">Auction complete</p>
          <h1 className="mt-1 font-display text-3xl font-bold uppercase leading-tight sm:text-4xl">
            {sold.length} sold for {inr(total)}
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            {unsold.length} unsold · {auction.teams.length} teams
          </p>
        </div>

        {highlights.length > 0 && (
          <section aria-label="Highlights" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {highlights.map((h) => (
              <div key={h.kind} className="flex min-w-0 flex-col gap-1 rounded-card border border-line bg-surface p-4">
                <span className="text-xs font-bold uppercase tracking-wider text-primary-soft-fg">{h.label}</span>
                <span className="truncate font-display text-xl font-bold uppercase leading-tight">{h.title}</span>
                <span className="text-sm text-fg-muted">{h.detail}</span>
              </div>
            ))}
          </section>
        )}

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {auction.teams.map((team) => {
            const squad = squadOf(auction, team.id);
            return (
              <section key={team.id} className="rounded-card border border-line bg-surface">
                <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-3">
                  <h2 className="flex min-w-0 items-center gap-2 font-display text-lg font-bold uppercase [overflow-wrap:anywhere]">
                    <span className="h-3 w-3 flex-shrink-0 rounded-sm" style={{ background: team.color }} aria-hidden />
                    {team.name}
                  </h2>
                  <span className="shrink-0 text-xs tabular-nums text-fg-muted">{inr(teamSpent(auction, team.id))} spent</span>
                </header>
                {squad.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-fg-subtle">No purchases.</p>
                ) : (
                  <ul>
                    {squad.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 border-t border-line px-4 py-2 text-sm">
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          {p.name} <span className="text-fg-subtle">{ROLE_LABEL[p.role]}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-fg-muted">{inr(p.soldPrice ?? 0)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>

        {unsold.length > 0 && <p className="text-sm text-fg-muted">Unsold: {unsold.map((p) => p.name).join(", ")}</p>}
      </main>
    </>
  );
}

const SPARKS = [
  { left: 8, delay: 0, duration: 9 },
  { left: 19, delay: 3, duration: 11 },
  { left: 33, delay: 6, duration: 10 },
  { left: 47, delay: 1.5, duration: 12 },
  { left: 58, delay: 4.5, duration: 9.5 },
  { left: 71, delay: 2, duration: 11.5 },
  { left: 84, delay: 5, duration: 10 },
  { left: 93, delay: 7, duration: 12 },
];

const CONFETTI_COLORS = ["#5FA8E8", "#F2C27B", "#8FE6BE", "#FFFFFF", "#5FA8E8", "#F2C27B", "#B5BDFF", "#8FE6BE", "#FFFFFF", "#5FA8E8", "#F2C27B", "#B5BDFF"];
const CONFETTI = CONFETTI_COLORS.map((color, i) => ({ color, left: 4 + i * 8, delay: (i % 5) * 0.1 }));

const HIGHLIGHT_COLOR: Record<AuctionHighlightKind, string> = {
  topBuy: "#F2C27B",
  biggestSpender: "#7FB3E8",
  biddingWar: "#F2A3A3",
  bestValue: "#8FE6BE",
};

/** For a projector or TV in the room: readable from across the hall, no site chrome. Open with ?screen=big. */
function BigScreen({ auction }: { auction: Auction }) {
  const { player, top, teamShort, recentSold, teams, pool, done } = room(auction);
  const completed = auction.status === "completed";
  const finalSold = auction.players.filter((p) => p.status === "sold");
  const finalTotal = finalSold.reduce((sum, p) => sum + (p.soldPrice ?? 0), 0);
  const highlights = completed ? auctionHighlights(auction) : [];
  const sold = player?.status === "sold";
  const unsold = player?.status === "unsold";
  const isResult = sold || unsold;
  const isOpen = !!player && !top;
  const showTimer = !!player && !isOpen && !isResult;
  const lotNo = Math.min(done + 1, Math.max(pool, 1));
  const showPips = !completed && pool > 0 && pool <= 24;
  const winner = sold ? teamById(auction, player!.soldToTeamId) : teams.find((t) => t.team.id === top?.teamId)?.team;
  const bids = player ? activeBids(auction, player.id) : [];
  const trail = bids.length > 1 ? bids.slice(0, -1).reverse().slice(0, 4) : [];
  const tickerItems = auction.events
    .filter((e) => (e.type === "sold" || e.type === "unsold") && !e.reverted)
    .slice(-12)
    .reverse()
    .map((e) => {
      const p = playerById(auction, e.payload.playerId as string);
      const name = p?.name ?? "Player";
      if (e.type === "unsold") return { name, text: " went unsold ", amt: "", dot: "#5C6B82", amtColor: "#8FA3C0" };
      const t = teamById(auction, (e.payload.teamId as string) ?? p?.soldToTeamId ?? undefined);
      const amount = typeof e.payload.amount === "number" ? e.payload.amount : (p?.soldPrice ?? 0);
      return { name, text: ` sold to ${t?.shortName ?? "—"} `, amt: inr(amount), dot: t?.color ?? "#5FA8E8", amtColor: "#8FE6BE" };
    });

  return (
    <main className="relative h-screen overflow-hidden supports-[height:100dvh]:h-[100dvh] bg-[#070B14] text-[#EEF2F7]" style={{ fontFamily: "'Inter','Segoe UI',system-ui,sans-serif" }}>
      <div aria-hidden className="absolute inset-0 overflow-hidden">
        <div
          className="sp-bg absolute -inset-[4%] bg-cover [background-position:center_62%] [filter:saturate(1.15)_brightness(.62)_contrast(1.05)]"
          style={{ backgroundImage: "url(/images/hero-ground.jpg)" }}
        />
        <div className="absolute inset-0 bg-[#12306A] opacity-60 [mix-blend-mode:color]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_55%_at_50%_38%,rgba(74,158,224,0.26)_0%,rgba(7,11,20,0)_70%),linear-gradient(180deg,rgba(7,11,20,0.78)_0%,rgba(7,11,20,0.35)_22%,rgba(7,11,20,0.55)_55%,rgba(7,11,20,0.94)_80%,#070B14_100%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_120%_90%_at_50%_50%,rgba(7,11,20,0)_55%,rgba(7,11,20,0.85)_100%)]" />
        <div
          className="sp-beam sp-beam-l absolute left-[2%] top-[-30%] h-[150%] w-[42%] [clip-path:polygon(44%_0,56%_0,100%_100%,0_100%)] [mix-blend-mode:screen] blur-[6px]"
          style={{ background: "linear-gradient(180deg,rgba(191,227,255,0.22) 0%,rgba(191,227,255,0.05) 45%,rgba(191,227,255,0) 70%)" }}
        />
        <div
          className="sp-beam sp-beam-r absolute right-[2%] top-[-30%] h-[150%] w-[42%] [clip-path:polygon(44%_0,56%_0,100%_100%,0_100%)] [mix-blend-mode:screen] blur-[6px]"
          style={{ background: "linear-gradient(180deg,rgba(191,227,255,0.22) 0%,rgba(191,227,255,0.05) 45%,rgba(191,227,255,0) 70%)" }}
        />
        {SPARKS.map((s) => (
          <span
            key={s.left}
            className="sp-spark absolute bottom-[-10px] h-[3px] w-[3px] rounded-sm bg-[#BFE3FF] [box-shadow:0_0_8px_#5FA8E8]"
            style={{ left: `${s.left}%`, animationDelay: `${s.delay}s`, animationDuration: `${s.duration}s` }}
          />
        ))}
      </div>

      <div className="relative mx-auto flex h-full max-w-[1400px] flex-col gap-4 overflow-hidden px-5 pt-5 sm:px-9 sm:pt-6">
        <header className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-2.5">
            <svg width="36" height="36" viewBox="0 0 100 100" role="img" aria-label="CricsHub">
              <path d="M66.9 17.2 A40 40 0 1 0 66.9 82.8 L70.7 70.8 A28 28 0 1 1 70.7 29.2 Z" fill="#5FA8E8" />
              <path
                d="M38.60 37.00 L38.09 37.05 L37.61 37.20 L37.16 37.44 L36.76 37.76 L36.44 38.16 L36.20 38.61 L36.05 39.09 L36.00 39.60 L36.00 52.42 L44.00 50.13 L44.00 39.60 L43.95 39.09 L43.80 38.61 L43.56 38.16 L43.24 37.76 L42.84 37.44 L42.39 37.20 L41.91 37.05 L41.40 37.00 L38.60 37.00Z M36.00 71.40 L36.05 71.91 L36.20 72.39 L36.44 72.84 L36.76 73.24 L37.16 73.56 L37.61 73.80 L38.09 73.95 L38.60 74.00 L41.40 74.00 L41.91 73.95 L42.39 73.80 L42.84 73.56 L43.24 73.24 L43.56 72.84 L43.80 72.39 L43.95 71.91 L44.00 71.40 L44.00 65.31 L37.59 67.15 L36.44 67.36 L36.00 67.36 L36.00 71.40Z M58.60 37.00 L58.09 37.05 L57.61 37.20 L57.16 37.44 L56.76 37.76 L56.44 38.16 L56.20 38.61 L56.05 39.09 L56.00 39.60 L56.00 46.69 L61.45 45.12 L62.60 44.91 L63.78 44.93 L64.00 44.98 L64.00 39.60 L63.95 39.09 L63.80 38.61 L63.56 38.16 L63.24 37.76 L62.84 37.44 L62.39 37.20 L61.91 37.05 L61.40 37.00 L58.60 37.00Z M56.00 71.40 L56.05 71.91 L56.20 72.39 L56.44 72.84 L56.76 73.24 L57.16 73.56 L57.61 73.80 L58.09 73.95 L58.60 74.00 L61.40 74.00 L61.91 73.95 L62.39 73.80 L62.84 73.56 L63.24 73.24 L63.56 72.84 L63.80 72.39 L63.95 71.91 L64.00 71.40 L64.00 59.58 L56.00 61.87 L56.00 71.40Z"
                fill="#FFFFFF"
              />
              <rect x="34.5" y="30.6" width="11" height="3.8" rx="1.9" fill="#5FA8E8" />
              <rect x="54.5" y="30.6" width="11" height="3.8" rx="1.9" fill="#5FA8E8" />
              <g transform="rotate(-16 50 56)">
                <rect x="31" y="50.5" width="37" height="11" rx="4.2" fill="#FFFFFF" />
                <path d="M67 53.4 h17.5 a2.3 2.3 0 0 1 0 4.6 H67 z" fill="#FFFFFF" />
              </g>
              <circle cx="83" cy="31.5" r="5.6" fill="#5FA8E8" />
            </svg>
            <span className="h-7 w-px bg-[rgba(191,227,255,0.25)]" />
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[10px] font-bold tracking-[2px] text-[#A8CCF2]">PLAYER AUCTION</span>
            <h1 className="m-0 truncate font-display text-2xl font-extrabold uppercase leading-none tracking-wide sm:text-3xl">{auction.name}</h1>
          </span>
          {completed ? (
            <span className="flex h-7 items-center gap-1.5 rounded-full bg-[#2F6DB8] px-3 text-xs font-extrabold tracking-wider">
              <i className="ri-trophy-fill text-sm" aria-hidden />
              COMPLETE
            </span>
          ) : (
            (auction.status === "live" || auction.status === "paused") && (
              <span className="flex h-7 items-center gap-1.5 rounded-full bg-[#E5484D] px-3 text-xs font-extrabold tracking-wider">
                <span className="sp-live h-2 w-2 rounded-full bg-white" />
                {auction.status === "paused" ? "PAUSED" : "LIVE"}
              </span>
            )
          )}
          <span className="ml-auto flex items-center gap-3.5">
            {showPips && (
              <span aria-hidden className="flex gap-1">
                {Array.from({ length: pool }, (_, i) => {
                  const idx = i + 1;
                  const atCurrent = idx === lotNo;
                  return (
                    <span
                      key={i}
                      className="h-2 rounded-full transition-all duration-300"
                      style={{
                        width: atCurrent ? 22 : 7,
                        background: idx < lotNo ? "#5FA8E8" : atCurrent ? "#FFFFFF" : "rgba(127,179,232,0.25)",
                        boxShadow: atCurrent ? "0 0 10px rgba(191,227,255,0.8)" : "none",
                      }}
                    />
                  );
                })}
              </span>
            )}
            <span className="font-display text-xl font-bold">
              {completed ? (
                <>
                  {finalSold.length} sold <span className="text-[#8FA3C0]">· {inr(finalTotal)}</span>
                </>
              ) : (
                <>
                  Player {lotNo} <span className="text-[#8FA3C0]">of {pool}</span>
                </>
              )}
            </span>
          </span>
        </header>

        <div className="relative grid min-h-0 flex-1 grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
          {completed ? (
            <div className="flex h-full flex-col justify-center gap-6 lg:col-span-2">
              <div>
                <p className="font-display text-5xl font-black uppercase leading-none sm:text-7xl">Auction complete</p>
                <p className="mt-2.5 text-lg text-[#A8CCF2] sm:text-xl">
                  {finalSold.length} players sold for {inr(finalTotal)}
                </p>
              </div>
              {highlights.length > 0 && (
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  {highlights.map((h) => (
                    <div key={h.kind} className="min-w-0 rounded-2xl border border-[rgba(127,179,232,0.25)] bg-[rgba(11,18,34,0.72)] p-4 backdrop-blur-md">
                      <span className="text-[11px] font-extrabold tracking-[2.5px]" style={{ color: HIGHLIGHT_COLOR[h.kind] }}>
                        {h.label.toUpperCase()}
                      </span>
                      <div className="mt-1.5 truncate font-display text-2xl font-extrabold uppercase">{h.title}</div>
                      <div className="mt-0.5 truncate text-sm text-[#C9D3E2]">{h.detail}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : player ? (
            <>
              <div key={`card-${player.id}`} className="sp-in relative mx-auto aspect-[4/5] w-full max-w-[340px]">
                <div
                  aria-hidden
                  className="sp-halo absolute -inset-10 rounded-full"
                  style={{ background: `radial-gradient(closest-side, ${sold ? "rgba(111,214,168,0.45)" : unsold ? "rgba(127,140,160,0.25)" : "rgba(95,168,232,0.45)"}, rgba(7,11,20,0) 100%)` }}
                />
                <div className="absolute inset-0 overflow-hidden rounded-[28px] border-[1.5px] border-[rgba(127,179,232,0.55)] bg-[linear-gradient(165deg,#1A3566_0%,#101B33_55%,#0B1222_100%)] [box-shadow:0_30px_60px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.12)]">
                  {player.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={player.photoUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
                  ) : (
                    <>
                      <svg aria-hidden width="100%" height="100%" viewBox="0 0 380 475" preserveAspectRatio="xMidYMid slice" className="absolute inset-0">
                        <circle cx="190" cy="230" r="150" fill="none" stroke="#7FB3E8" strokeOpacity="0.14" strokeWidth="1.5" />
                        <circle cx="190" cy="230" r="100" fill="none" stroke="#7FB3E8" strokeOpacity="0.12" strokeWidth="1.2" strokeDasharray="4 8" />
                        <path d="M-20 400 L400 300" stroke="#5FA8E8" strokeOpacity="0.12" strokeWidth="40" />
                      </svg>
                      <span className="absolute inset-0 flex items-center justify-center font-display text-[140px] font-black leading-none tracking-tight text-[#EEF2F7] [text-shadow:0_12px_40px_rgba(0,0,0,0.5)]">
                        {initials(player.name)}
                      </span>
                    </>
                  )}
                  <span className="absolute left-4 top-4 flex h-7 items-center gap-1.5 rounded-full border border-[rgba(127,179,232,0.35)] bg-[rgba(7,11,20,0.55)] px-3 text-[11px] font-bold tracking-wider text-[#BFE3FF]">
                    {player.role}
                  </span>
                  <span
                    className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-[#2F6DB8] font-display text-xl font-extrabold"
                    aria-label={`Category ${player.category}`}
                  >
                    {player.category}
                  </span>
                  <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-[linear-gradient(180deg,rgba(7,11,20,0)_0%,rgba(7,11,20,0.85)_70%)] p-4">
                    <span className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-bold tracking-wider text-[#8FA3C0]">BASE PRICE</span>
                      <span className="font-display text-xl font-extrabold">{inr(player.basePrice)}</span>
                    </span>
                    {player.nationality && <span className="text-xs font-semibold text-[#A8CCF2]">{player.nationality}</span>}
                  </div>
                </div>
              </div>

              <section aria-live="polite" className="relative flex min-w-0 flex-col gap-3">
                <span key={`role-${player.id}`} className="sp-up text-sm font-extrabold uppercase tracking-[4px] text-[#7FB3E8] sm:text-base">
                  {ROLE_LABEL[player.role]} · Category {player.category}
                </span>
                <h2
                  key={`name-${player.id}`}
                  className="sp-up m-0 font-display font-black uppercase leading-[0.88] [font-size:clamp(44px,7vw,112px)] [overflow-wrap:anywhere] [text-shadow:0_10px_40px_rgba(0,0,0,0.45)]"
                >
                  {player.name}
                </h2>

                <div className="mt-2 flex flex-wrap items-center gap-7">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <span className="text-sm font-extrabold tracking-[3px]" style={{ color: sold ? "#8FE6BE" : unsold ? "#8FA3C0" : "#7FB3E8" }}>
                      {unsold ? "NO BIDS" : sold ? "SOLD FOR" : isOpen ? "OPENING PRICE" : "CURRENT BID"}
                    </span>
                    <span
                      key={`amt-${player.id}-${top?.id ?? "base"}`}
                      className="sp-pop font-display font-black leading-[0.9] [font-size:clamp(52px,8vw,128px)]"
                      style={{ color: unsold ? "#8FA3C0" : "#F4F8FF", textShadow: `0 0 40px ${sold ? "rgba(111,214,168,0.35)" : "rgba(95,168,232,0.35)"}` }}
                    >
                      {inr(unsold ? player.basePrice : (top?.amount ?? player.basePrice))}
                    </span>
                  </div>
                  {showTimer && (
                    <div aria-hidden className="relative h-[72px] w-[72px] flex-shrink-0 sm:h-[86px] sm:w-[86px]">
                      <svg width="100%" height="100%" viewBox="0 0 80 80">
                        <circle cx="40" cy="40" r="34" fill="rgba(7,11,20,0.6)" stroke="rgba(127,179,232,0.2)" strokeWidth="5" />
                        <circle className="sp-ring" cx="40" cy="40" r="34" fill="none" stroke="#5FA8E8" strokeWidth="5" strokeLinecap="round" strokeDasharray="90 123.6" transform="rotate(-90 40 40)" />
                      </svg>
                      <span className="absolute inset-0 flex flex-col items-center justify-center text-center text-[10px] font-extrabold leading-tight tracking-wider text-[#5FA8E8]">
                        <span>BIDDING</span>
                        <span>OPEN</span>
                      </span>
                    </div>
                  )}
                </div>

                {winner && (
                  <div
                    key={`leader-${player.id}-${winner.id}`}
                    className="sp-pop flex items-center gap-3 self-start rounded-2xl border border-[rgba(127,179,232,0.3)] bg-[rgba(11,18,34,0.78)] py-2.5 pl-2.5 pr-4 backdrop-blur-md"
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl font-display text-lg font-black text-[#0A0E17]" style={{ background: winner.color }}>
                      {winner.shortName}
                    </span>
                    <span className="flex flex-col">
                      <span className="text-[11px] font-extrabold tracking-wider text-[#8FA3C0]">{sold ? "SOLD TO" : "LEADING"}</span>
                      <span className="font-display text-xl font-extrabold">
                        {winner.name} · {sold ? "new signing" : "highest bid"}
                      </span>
                    </span>
                  </div>
                )}

                {trail.length > 0 && (
                  <ol aria-label="Bid history" className="m-0 mt-1 flex list-none flex-wrap gap-2 p-0">
                    {trail.map((b, i) => (
                      <li
                        key={b.id}
                        className="flex h-8 items-center gap-2 rounded-full border border-[rgba(127,179,232,0.2)] bg-[rgba(11,18,34,0.7)] px-3 text-[13px] font-semibold text-[#C9D3E2]"
                        style={{ opacity: 1 - i * 0.2 }}
                      >
                        <span className="h-2 w-2 rounded-full" style={{ background: teamById(auction, b.teamId)?.color }} />
                        {teamShort(b.teamId)} · {inr(b.amount)}
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              {isResult && (
                <div key={`confetti-${player.id}`} aria-hidden className="pointer-events-none absolute inset-x-0 -top-5 overflow-hidden lg:inset-x-[20%]">
                  {CONFETTI.map((c) => (
                    <span key={c.left} className="sp-conf absolute -top-3.5 h-3.5 w-[9px] rounded-sm" style={{ left: `${c.left}%`, background: c.color, animationDelay: `${c.delay}s` }} />
                  ))}
                </div>
              )}
              {isResult && (
                <div
                  key={`stamp-${player.id}`}
                  role="status"
                  className="sp-stamp pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-2xl border-[5px] px-8 py-3.5 text-center backdrop-blur-sm lg:left-[64%]"
                  style={{ borderColor: sold ? "#8FE6BE" : "#A3AFC2", background: sold ? "rgba(10,40,32,0.82)" : "rgba(20,26,40,0.85)", boxShadow: "0 24px 60px rgba(0,0,0,0.5)" }}
                >
                  <span className="block font-display text-6xl font-black uppercase leading-[0.9] tracking-[4px] sm:text-7xl" style={{ color: sold ? "#8FE6BE" : "#A3AFC2" }}>
                    {sold ? "SOLD!" : "UNSOLD"}
                  </span>
                  <span className="mt-1.5 block whitespace-nowrap text-sm font-bold tracking-wide text-[#EEF2F7] sm:text-base">
                    {sold && winner ? `${player.name} → ${winner.shortName} for ${inr(player.soldPrice ?? 0)}` : "Back in the pool for round 2"}
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="lg:col-span-2">
              <p className="font-display text-4xl font-black uppercase sm:text-6xl">Next player coming up</p>
              {recentSold[0] && (
                <p className="mt-3 text-lg text-[#A8CCF2] sm:text-xl">
                  Last sale: {recentSold[0].name} → {teamShort(recentSold[0].soldToTeamId)} for {inr(recentSold[0].soldPrice ?? 0)}
                </p>
              )}
            </div>
          )}
        </div>

        <section aria-label="Teams" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {teams.map(({ team, left, pct, squad }) => {
            const leading = !isResult && top?.teamId === team.id;
            const won = sold && player?.soldToTeamId === team.id;
            const full = squad >= auction.rules.maxSquad;
            return (
              <div
                key={team.id}
                className={cn(
                  "relative overflow-hidden rounded-2xl border px-3.5 py-3 backdrop-blur-md transition-transform duration-300",
                  (leading || won) && "sp-lead -translate-y-1.5",
                )}
                style={{ background: leading || won ? "rgba(22,39,74,0.86)" : "rgba(11,18,34,0.72)", borderColor: leading || won ? team.color : "rgba(127,179,232,0.2)" }}
              >
                <span aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: team.color }} />
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display text-2xl font-extrabold">{team.shortName}</span>
                  {auction.rules.maxSquad <= 6 && (
                    <span className="flex gap-1" aria-label={`${squad} of ${auction.rules.maxSquad} players`}>
                      {Array.from({ length: auction.rules.maxSquad }, (_, i) => (
                        <span
                          key={i}
                          className="h-2.5 w-2.5 rounded-sm border"
                          style={{ background: i < squad ? team.color : "transparent", borderColor: i < squad ? team.color : "rgba(127,179,232,0.35)" }}
                        />
                      ))}
                    </span>
                  )}
                </div>
                <span className="mt-0.5 block text-[11px] font-bold tracking-wide" style={{ color: won || leading ? team.color : "#8FA3C0" }}>
                  {won ? "WON THE BID" : leading ? "LEADING BID" : full ? "SQUAD FULL" : `${squad} / ${auction.rules.maxSquad} PLAYERS`}
                </span>
                <div aria-hidden className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[rgba(127,179,232,0.14)]">
                  <div className="sp-bar h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, background: team.color }} />
                </div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-[11px] font-semibold text-[#8FA3C0]">Purse left</span>
                  <span className="font-display text-lg font-extrabold">{compactInr(left)}</span>
                </div>
              </div>
            );
          })}
        </section>

        <footer className="relative -mx-5 mt-1 flex h-11 flex-shrink-0 items-center overflow-hidden border-t border-[rgba(127,179,232,0.18)] bg-[rgba(7,11,20,0.85)] sm:-mx-9">
        <span className="flex h-full flex-shrink-0 items-center gap-2 bg-[#2F6DB8] pl-9 pr-4 text-xs font-extrabold tracking-wider text-white">RECENT RESULTS</span>
        <div className="flex-1 overflow-hidden">
          {tickerItems.length > 0 ? (
            <div className="sp-ticker flex w-max">
              {[...tickerItems, ...tickerItems].map((k, i) => (
                <span key={i} className="flex items-center gap-2.5 whitespace-nowrap px-6 text-sm text-[#C9D3E2]">
                  <span className="h-2 w-2 rounded-full" style={{ background: k.dot }} />
                  <b className="font-bold text-white">{k.name}</b>
                  {k.text}
                  {k.amt && (
                    <b className="font-display text-lg" style={{ color: k.amtColor }}>
                      {k.amt}
                    </b>
                  )}
                </span>
              ))}
            </div>
          ) : (
            <span className="px-6 text-sm text-[#8FA3C0]">No results yet.</span>
          )}
        </div>
        </footer>
      </div>

      <style>{`
        @keyframes spZoom{from{transform:scale(1)}to{transform:scale(1.08) translateY(-1%)}}
        .sp-bg{animation:spZoom 28s ease-in-out infinite alternate}
        @keyframes spSweepL{from{transform:rotate(-24deg)}to{transform:rotate(-8deg)}}
        @keyframes spSweepR{from{transform:rotate(22deg)}to{transform:rotate(7deg)}}
        .sp-beam-l{animation:spSweepL 9s ease-in-out infinite alternate;transform-origin:50% 0}
        .sp-beam-r{animation:spSweepR 11s ease-in-out infinite alternate;transform-origin:50% 0}
        @keyframes spRise{0%{transform:translateY(0);opacity:0}15%{opacity:.9}100%{transform:translateY(-760px);opacity:0}}
        .sp-spark{animation-name:spRise;animation-timing-function:linear;animation-iteration-count:infinite}
        @keyframes spLive{0%{box-shadow:0 0 0 0 rgba(255,107,107,0.7)}70%{box-shadow:0 0 0 10px rgba(255,107,107,0)}100%{box-shadow:0 0 0 0 rgba(255,107,107,0)}}
        .sp-live{animation:spLive 1.6s infinite}
        @keyframes spIn{from{opacity:0;transform:translateX(-40px) scale(.96)}to{opacity:1;transform:none}}
        .sp-in{animation:spIn .7s cubic-bezier(.2,.8,.2,1) both}
        @keyframes spUp{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
        .sp-up{animation:spUp .6s cubic-bezier(.2,.8,.2,1) both}
        @keyframes spPop{0%{transform:scale(.86);filter:brightness(1.8)}55%{transform:scale(1.05)}100%{transform:scale(1);filter:none}}
        .sp-pop{animation:spPop .55s cubic-bezier(.2,.8,.2,1) both;transform-origin:left center}
        @keyframes spRingSweep{from{transform:rotate(-90deg)}to{transform:rotate(270deg)}}
        .sp-ring{animation:spRingSweep 3s linear infinite;transform-origin:40px 40px}
        @keyframes spGlow{0%,100%{box-shadow:0 0 0 1px rgba(95,168,232,.6),0 0 30px rgba(95,168,232,.25)}50%{box-shadow:0 0 0 1px rgba(95,168,232,.9),0 0 46px rgba(95,168,232,.5)}}
        .sp-lead{animation:spGlow 1.6s ease-in-out infinite}
        @keyframes spHalo{0%,100%{opacity:.55;transform:scale(1)}50%{opacity:.9;transform:scale(1.06)}}
        .sp-halo{animation:spHalo 3s ease-in-out infinite}
        @keyframes spStamp{0%{opacity:0;transform:translate(-50%,-50%) rotate(-14deg) scale(2.2)}60%{opacity:1;transform:translate(-50%,-50%) rotate(-8deg) scale(.94)}100%{opacity:1;transform:translate(-50%,-50%) rotate(-8deg) scale(1)}}
        .sp-stamp{animation:spStamp .6s cubic-bezier(.2,.8,.2,1) both}
        @keyframes spConf{0%{transform:translateY(0) rotate(0);opacity:0}8%{opacity:1}100%{transform:translateY(620px) rotate(600deg);opacity:0}}
        .sp-conf{animation:spConf 2.6s ease-in both}
        @keyframes spTick{from{transform:translateX(0)}to{transform:translateX(-50%)}}
        .sp-ticker{animation:spTick 40s linear infinite}
        @keyframes spBar{from{width:0}}
        .sp-bar{animation:spBar 1.2s cubic-bezier(.2,.8,.2,1) both}
        @media (prefers-reduced-motion: reduce){
          .sp-bg,.sp-beam-l,.sp-beam-r,.sp-spark,.sp-live,.sp-ticker,.sp-lead,.sp-halo,.sp-conf,.sp-ring{animation:none}
          .sp-spark,.sp-conf{display:none}
          .sp-in,.sp-up,.sp-pop,.sp-stamp,.sp-bar{animation-duration:1ms}
        }
      `}</style>
    </main>
  );
}
