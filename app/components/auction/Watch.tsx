"use client";

import { AppHeader } from "@/app/components/layout/AppHeader";
import { AuctionStatusBadge, AuctionSubnav, PlayerStateBadge } from "@/app/components/auction/chrome";
import { Alert, Badge, cn } from "@/app/components/ui";
import { activeBids, highestBid, queue, squadOf, teamBudget, teamRemaining } from "@/lib/auction/engine";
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

/** Read-only room view. Bidding stays with the auctioneer. Registered players also see their own lot. */
export function Watch({ auction, bigScreen = false }: { auction: Auction; bigScreen?: boolean }) {
  return bigScreen ? <BigScreen auction={auction} /> : <Spectator auction={auction} />;
}

function Spectator({ auction }: { auction: Auction }) {
  const { player, top, leader, recentSold, ticker, teamShort, teams, pool, done } = room(auction);
  const me = auction.myPlayerId ? auction.players.find((p) => p.id === auction.myPlayerId) : undefined;
  const myTurn = !!me && me.id === auction.currentPlayerId && me.status === "in_auction";
  const myPlace = me && me.status === "available" ? queue(auction).findIndex((p) => p.id === me.id) : -1;
  const sold = player?.status === "sold";

  return (
    <>
      <AppHeader context="Spectator" />
      <main className="container-page space-y-5 py-6 sm:py-10">
        <AuctionSubnav auction={auction} />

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
        ) : (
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

/** For a projector or TV in the room: readable from across the hall, no site chrome. Open with ?screen=big. */
function BigScreen({ auction }: { auction: Auction }) {
  const { player, top, leader, recentSold, teamShort, teams, pool, done } = room(auction);
  const sold = player?.status === "sold";

  return (
    <main className="flex min-h-[100dvh] flex-col gap-6 bg-canvas p-5 text-fg sm:p-8 xl:p-12">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <span className="min-w-0 font-display text-2xl font-bold uppercase tracking-wide [overflow-wrap:anywhere] sm:text-3xl xl:text-4xl">{auction.name}</span>
        <AuctionStatusBadge status={auction.status} />
        <span className="ml-auto font-mono text-lg text-fg-muted xl:text-2xl">
          {done}/{pool} players
        </span>
      </header>

      <section className="grid flex-1 grid-cols-[minmax(0,1fr)] items-center gap-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        {player ? (
          <>
            <PlayerAvatar player={player} className="hidden aspect-[4/5] w-full rounded-3xl text-8xl lg:flex" />
            <div className="relative flex min-w-0 flex-col gap-4">
              <p className="text-lg font-semibold uppercase tracking-[0.16em] text-primary-soft-fg xl:text-2xl">
                {[ROLE_LABEL[player.role], player.category && `Category ${player.category}`].filter(Boolean).join(" · ")}
              </p>
              <h1 className="font-display text-5xl font-bold uppercase leading-[0.88] [overflow-wrap:anywhere] sm:text-6xl xl:text-8xl">{player.name}</h1>
              <div>
                <p className={cn("text-lg font-bold uppercase tracking-[0.16em] xl:text-2xl", sold ? "text-success-soft-fg" : "text-primary-soft-fg")}>
                  {sold ? "Sold for" : top ? "Current bid" : "Opening price"}
                </p>
                <p className="font-display text-6xl font-bold tabular-nums leading-none sm:text-8xl xl:text-[11rem]">{inr(top?.amount ?? player.basePrice)}</p>
              </div>
              {leader && (
                <span className="max-w-full self-start truncate rounded-2xl px-5 py-2 font-display text-3xl font-bold uppercase text-white xl:text-5xl" style={{ background: leader.color }}>
                  {leader.name}
                </span>
              )}
              {sold && (
                <span className="pointer-events-none absolute right-0 top-0 -rotate-6 rounded-2xl border-[6px] border-success bg-canvas/80 px-6 py-1 font-display text-6xl font-bold uppercase tracking-wider text-success xl:text-8xl">
                  Sold
                </span>
              )}
            </div>
          </>
        ) : (
          <div className="lg:col-span-2">
            <p className="font-display text-5xl font-bold uppercase xl:text-8xl">Next player coming up</p>
            {recentSold[0] && (
              <p className="mt-4 text-2xl text-fg-muted xl:text-3xl">
                Last sale: {recentSold[0].name} → {teamShort(recentSold[0].soldToTeamId)} for {inr(recentSold[0].soldPrice ?? 0)}
              </p>
            )}
          </div>
        )}
      </section>

      <footer aria-label="Purse left per team" className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-8">
        {teams.map(({ team, left, pct, squad }) => (
          <div key={team.id} className={cn("flex min-w-0 flex-col gap-2 rounded-2xl border-2 bg-surface px-4 py-3", leader?.id === team.id ? "border-primary" : "border-line")}>
            <div className="flex items-baseline justify-between gap-2">
              <b className="truncate font-display text-2xl xl:text-3xl">{team.shortName}</b>
              <span className="font-mono text-sm text-fg-muted xl:text-base">
                {squad}/{auction.rules.maxSquad}
              </span>
            </div>
            <span className="h-2 overflow-hidden rounded-full bg-line" aria-hidden>
              <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: pct < 20 ? "rgb(var(--warning))" : team.color }} />
            </span>
            <span className="font-mono text-lg font-semibold xl:text-2xl">{compactInr(left)}</span>
          </div>
        ))}
      </footer>
    </main>
  );
}
