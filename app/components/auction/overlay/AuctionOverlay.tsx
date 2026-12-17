"use client";

/**
 * Transparent 1920×1080 auction overlay for OBS and vMix, from the Stitch "Cricket Broadcast Overlay System"
 * screens. The lower-third follows the auction by itself (on the block → bidding → sold / unsold → next up);
 * the auctioneer puts the team purses or a squad card on air from the console.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Barlow_Condensed, Commissioner } from "next/font/google";
import { activeBids, highestBid, queue, squadOf, teamBudget, teamById, teamRemaining, teamSpent } from "@/lib/auction/engine";
import { inr } from "@/lib/auction/format";
import type { OverlayState } from "@/lib/auction/store";
import type { Auction, AuctionPlayer, AuctionTeam, PlayerRole } from "@/lib/auction/types";

const num = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700", "800"], display: "block", variable: "--ao-num" });
const sans = Commissioner({ subsets: ["latin"], weight: ["600", "700", "800"], display: "block", variable: "--ao-sans" });

const ROLE: Record<PlayerRole, string> = { BAT: "Batter", BOWL: "Bowler", AR: "All-rounder", WK: "Wicketkeeper" };
const ROLE_SHORT: Record<PlayerRole, string> = { BAT: "BAT", BOWL: "BOWL", AR: "ALL", WK: "WK" };
const DEFAULT_COLOR = "#207BBE";

/** How long the SOLD / UNSOLD card stays before the next player strip takes over. */
const SOLD_MS = 6500;
const UNSOLD_MS = 5000;
/** The ring after each bid: a visual cue for the room, it never sells anything. */
const BID_RING_S = 10;

type Phase =
  | { kind: "none" }
  | { kind: "block"; player: AuctionPlayer }
  | { kind: "bidding"; player: AuctionPlayer }
  | { kind: "sold"; player: AuctionPlayer }
  | { kind: "unsold"; player: AuctionPlayer }
  | { kind: "next"; player: AuctionPlayer };

function initials(name: string) {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w.length > 1 ? w[w.length - 1][0] : (w[0]?.[1] ?? ""))).toUpperCase() || "?";
}

/** Long names drop a size so they never run into the price. */
function nameSize(name: string, base: number) {
  const n = name.length;
  if (n > 24) return Math.round(base * 0.62);
  if (n > 19) return Math.round(base * 0.74);
  if (n > 15) return Math.round(base * 0.86);
  return base;
}

function useNow(active: boolean, ms = 250) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [active, ms]);
  return now;
}

/** When this page first saw something (a sale, a bid): server clocks and OBS clocks never agree. */
function useFirstSeen(key: string | null) {
  const seen = useRef(new Map<string, number>());
  if (key && !seen.current.has(key)) seen.current.set(key, Date.now());
  return key ? seen.current.get(key)! : 0;
}

function usePhase(auction: Auction): { phase: Phase; resultSeenAt: number } {
  const player = auction.players.find((p) => p.id === auction.currentPlayerId) ?? null;
  const resultKey = player && (player.status === "sold" || player.status === "unsold") ? `${player.id}:${player.status}:${player.soldPrice ?? ""}` : null;
  const resultSeenAt = useFirstSeen(resultKey);
  const showingResult = !!resultKey && Date.now() - resultSeenAt < (player?.status === "sold" ? SOLD_MS : UNSOLD_MS);
  // Re-render when the result card's time is up.
  useNow(showingResult, 500);

  if (auction.status === "completed" || auction.status === "cancelled" || auction.status === "draft") return { phase: { kind: "none" }, resultSeenAt };
  if (player && player.status === "in_auction") {
    return { phase: { kind: highestBid(auction, player.id) ? "bidding" : "block", player }, resultSeenAt };
  }
  if (player && showingResult) return { phase: { kind: player.status === "sold" ? "sold" : "unsold", player }, resultSeenAt };
  const next = queue(auction)[0];
  return { phase: next ? { kind: "next", player: next } : { kind: "none" }, resultSeenAt };
}

function Photo({ player, className, style }: { player: AuctionPlayer; className: string; style?: React.CSSProperties }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className={className} style={style}>
      {player.photoUrl && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={player.photoUrl} alt="" onError={() => setBroken(true)} />
      ) : (
        <div className="ao-initials">{initials(player.name)}</div>
      )}
    </div>
  );
}

function RoleIcon({ role }: { role: PlayerRole }) {
  if (role === "BOWL")
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.4" />
        <path d="M7.5 7.5C10.5 10.5 13.5 13.5 16.5 16.5" stroke="currentColor" strokeWidth="2" strokeDasharray="2.5 2.5" />
      </svg>
    );
  if (role === "WK")
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M7 4v16M12 4v16M17 4v16M5 4h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    );
  if (role === "AR")
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
        <path d="M5 19L15 9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <circle cx="17.5" cy="6.5" r="3.5" stroke="currentColor" strokeWidth="2.2" />
      </svg>
    );
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 20L14 10M14 10l3-3 3 3-3 3z" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Crest() {
  return (
    <svg width="46" height="46" viewBox="0 0 46 46" fill="none" aria-hidden>
      <rect x="2" y="2" width="42" height="42" rx="12" fill="#13183A" stroke="#F5B700" strokeWidth="2" />
      <path d="M15 13V33M23 11V33M31 13V33" stroke="#F4F7FC" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M13 13.5H33" stroke="#8AC7F2" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="32" cy="30" r="5" fill="#207BBE" stroke="#F4F7FC" strokeWidth="1.6" />
    </svg>
  );
}

function statsOf(auction: Auction, p: AuctionPlayer): string[] {
  const out: string[] = [];
  if (p.nationality && p.nationality !== (auction.homeCountry ?? "India")) out.push(p.nationality);
  if (p.matches > 0) out.push(`${p.matches} matches`);
  if (p.battingAvg && !/^[-–—0.]*$/.test(p.battingAvg)) out.push(`Bat avg ${p.battingAvg}`);
  if (p.bowlingAvg && !/^[-–—0.]*$/.test(p.bowlingAvg)) out.push(`Bowl avg ${p.bowlingAvg}`);
  return out.slice(0, 3);
}

function categoryOf(p: AuctionPlayer) {
  return (p.category || ROLE[p.role]).toUpperCase();
}

/** Long names shorten middle names to initials ("Mohammed S. A. Siddiqui"). */
function shortName(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 3) return name;
  return [parts[0], ...parts.slice(1, -1).map((p) => `${p[0]}.`), parts[parts.length - 1]].join(" ");
}

function FitName({ text, base, className, style }: { text: string; base: number; className: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const [fit, setFit] = useState({ label: text, size: base });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const tries: [string, number][] = [[text, 0.62], [shortName(text), 0.5]];
    let best = { label: tries[tries.length - 1][0], size: Math.round(base * 0.5) };
    outer: for (const [label, min] of tries) {
      el.textContent = label;
      for (let s = base; s >= base * min; s -= 2) {
        el.style.fontSize = `${s}px`;
        if (el.scrollWidth <= el.clientWidth + 1) {
          best = { label, size: s };
          break outer;
        }
      }
    }
    el.textContent = best.label;
    el.style.fontSize = `${best.size}px`;
    setFit(best);
  }, [text, base]);
  return (
    <h1 ref={ref} className={className} title={text} style={{ ...style, fontSize: fit.size, flex: "0 1 auto" }}>
      {fit.label}
    </h1>
  );
}

// ─── Lower-third cards ─────────────────────────────────────────────────────────

function OnBlock({ auction, player }: { auction: Auction; player: AuctionPlayer }) {
  const stats = statsOf(auction, player);
  return (
    <>
      <Photo player={player} className="ao-card" />
      <div className="ao-bar" style={{ gridTemplateColumns: "260px 480px 330px 230px" }}>
        <div />
        <div className="ao-info">
          <div className="ao-row">
            <span className="ao-tag ao-tag-gold">Player On The Block</span>
          </div>
          <div className="ao-row ao-namerow">
            <FitName text={player.name} base={52} className="ao-name" />
            <span className="ao-role">
              <RoleIcon role={player.role} />
              {ROLE[player.role]}
            </span>
          </div>
          <div className="ao-category">
            CATEGORY: <span>{categoryOf(player)}</span>
          </div>
          <div className="ao-stats">
            {(stats.length ? stats : [`Base ${inr(player.basePrice)}`]).map((s, i) => (
              <span key={s} className="ao-stat">
                {i > 0 && <span className="ao-dot" />}
                {s}
              </span>
            ))}
          </div>
        </div>
        <div className="ao-price">
          <div className="ao-price-lbl">BASE PRICE</div>
          <div className="ao-price-amt ao-num">{inr(player.basePrice)}</div>
          <div className="ao-note">Awaiting Opening Bid</div>
        </div>
        <div className="ao-brand">
          <div className="ao-live">
            <span className="ao-live-dot" />
            LIVE AUCTION
          </div>
          <div className="ao-badge">
            <Crest />
            <div>
              <div className="ao-mark">
                Crics<span>Hub</span>
              </div>
              <div className="ao-title">{auction.tournament || auction.name}</div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function Bidding({ auction, player }: { auction: Auction; player: AuctionPlayer }) {
  const bids = activeBids(auction, player.id);
  const top = bids.at(-1)!;
  const team = teamById(auction, top.teamId);
  const color = team?.color || DEFAULT_COLOR;
  const seenAt = useFirstSeen(top.id);
  const now = useNow(true, 200);
  const left = Math.max(0, BID_RING_S - (now - seenAt) / 1000);
  const frac = left / BID_RING_S;
  const ring = left > 5 ? "#00C2FF" : left > 3 ? "#F59E0B" : "#E5484D";
  return (
    <>
      <Photo player={player} className="ao-card" style={{ borderColor: color, boxShadow: `0 14px 32px rgba(0,0,0,.72), 0 0 28px ${color}8C` }} />
      <div className="ao-bar" style={{ gridTemplateColumns: "260px 440px 380px 220px" }}>
        <div />
        <div className="ao-info">
          <div className="ao-row">
            <span className="ao-tag ao-tag-blue">Bidding Active</span>
            <span className="ao-tag ao-tag-plain ao-num">
              {bids.length} {bids.length === 1 ? "BID" : "BIDS"}
            </span>
          </div>
          <div className="ao-row ao-namerow">
            <FitName text={player.name} base={48} className="ao-name" />
            <span className="ao-role" style={{ fontSize: 12 }}>
              {ROLE[player.role]}
            </span>
          </div>
          <div className="ao-category">
            CATEGORY: <span>{categoryOf(player)}</span>
          </div>
          <div className="ao-stats">
            <span className="ao-stat">BASE {inr(player.basePrice)}</span>
          </div>
        </div>
        <div className="ao-price" style={{ background: "linear-gradient(180deg, rgba(245,183,0,.12) 0%, rgba(8,11,26,.72) 100%)" }}>
          <div className="ao-price-lbl">CURRENT BID</div>
          <div key={top.id} className="ao-price-amt ao-num ao-roll" style={{ fontSize: 74 }}>
            {inr(top.amount)}
          </div>
          <div key={`lead-${team?.id}`} className="ao-leading" style={{ ["--tc" as string]: color }}>
            <div className="ao-team-dot ao-num">{team?.shortName ?? "?"}</div>
            <div className="ao-leading-copy">
              <span className="ao-leading-lbl">LEADING BID</span>
              <span className="ao-leading-name">{team?.name ?? "—"}</span>
            </div>
          </div>
        </div>
        <div className="ao-brand" style={{ padding: "18px 20px" }}>
          <div className="ao-live" style={{ fontSize: 11, padding: "5px 12px" }}>
            <span className="ao-live-dot" />
            LIVE AUCTION
          </div>
          <div className={left > 0 && left <= 3 ? "ao-timer ao-urgent" : "ao-timer"}>
            <svg viewBox="0 0 112 112" className="ao-timer-svg">
              <circle cx="56" cy="56" r="46" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="8" />
              <circle
                cx="56"
                cy="56"
                r="46"
                fill="none"
                stroke={ring}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray="289"
                strokeDashoffset={289 * (1 - frac)}
                style={{ transition: "stroke-dashoffset .2s linear, stroke .3s" }}
              />
            </svg>
            <div className="ao-timer-center">
              {left > 0 ? (
                <>
                  <span className="ao-timer-num ao-num" style={{ color: left > 3 ? "#FFFFFF" : "#FF6B6F" }}>
                    {Math.ceil(left)}
                  </span>
                  <span className="ao-timer-unit">SEC</span>
                </>
              ) : (
                <span className="ao-timer-going ao-num">GOING</span>
              )}
            </div>
          </div>
          <div className="ao-mark" style={{ fontSize: 18 }}>
            Crics<span>Hub</span>
          </div>
        </div>
      </div>
    </>
  );
}

const CONFETTI = [
  { l: 210, b: 160, c: "#F5B700", x: -90, y: -140 },
  { l: 240, b: 160, c: "team", x: 45, y: -170 },
  { l: 280, b: 150, c: "#FFD24C", x: 120, y: -130 },
  { l: 190, b: 140, c: "#FFFFFF", x: -130, y: -90 },
  { l: 620, b: 170, c: "#F5B700", x: -60, y: -150 },
  { l: 680, b: 170, c: "team", x: 80, y: -160 },
  { l: 1020, b: 160, c: "#F5B700", x: 110, y: -140 },
  { l: 980, b: 160, c: "team", x: -70, y: -130 },
  { l: 460, b: 175, c: "#FFFFFF", x: 30, y: -180 },
  { l: 840, b: 165, c: "#FFD24C", x: -40, y: -170 },
];

function Sold({ auction, player }: { auction: Auction; player: AuctionPlayer }) {
  const team = teamById(auction, player.soldToTeamId);
  const color = team?.color || DEFAULT_COLOR;
  const price = player.soldPrice ?? 0;
  return (
    <>
      <div className="ao-burst" style={{ background: `radial-gradient(circle, rgba(245,183,0,.65) 0%, ${color}59 45%, transparent 72%)` }} />
      <div className="ao-confetti">
        {CONFETTI.map((c, i) => (
          <span
            key={i}
            className="ao-particle"
            style={{ left: c.l, bottom: c.b, background: c.c === "team" ? color : c.c, ["--tx" as string]: `${c.x}px`, ["--ty" as string]: `${c.y}px` }}
          />
        ))}
      </div>
      <Photo player={player} className="ao-card" style={{ borderColor: "#F5B700", boxShadow: "0 14px 32px rgba(0,0,0,.72), 0 0 26px rgba(245,183,0,.45)", zIndex: 25 }} />
      <div className="ao-stamp ao-num" style={{ background: color }}>
        SOLD!
      </div>
      <div
        className="ao-bar"
        style={{
          gridTemplateColumns: "260px 660px 380px",
          background: "linear-gradient(135deg, #080B1A 0%, #131B3A 55%, #0B253A 100%)",
          border: `2.5px solid ${color}`,
          boxShadow: `0 22px 54px rgba(4,6,16,.88), 0 0 36px ${color}59`,
          ["--trim" as string]: `linear-gradient(90deg, ${color} 0%, #F5B700 50%, ${color} 100%)`,
        }}
      >
        <div />
        <div className="ao-info" style={{ justifyContent: "center", gap: 12, padding: "24px 28px", borderRight: "1px solid rgba(255,255,255,.16)" }}>
          <div className="ao-row ao-namerow">
            <FitName text={player.name} base={50} className="ao-name" />
            <span className="ao-role" style={{ background: "rgba(255,255,255,.14)", fontSize: 12 }}>
              {ROLE[player.role]}
            </span>
          </div>
          <div className="ao-soldto" style={{ background: `${color}29`, borderColor: color }}>
            <div className="ao-team-badge ao-num" style={{ background: color }}>
              {team?.shortName ?? "?"}
            </div>
            <div className="ao-soldto-text">
              SOLD TO <span style={{ color: "#8FE4FF" }}>{team?.name ?? "—"}</span> FOR {inr(price)}
            </div>
          </div>
        </div>
        <div className="ao-final">
          <div className="ao-price-lbl">FINAL HAMMER PRICE</div>
          <div className="ao-final-amt ao-num">{inr(price)}</div>
          <div className="ao-mark" style={{ fontSize: 20, marginTop: 10 }}>
            Crics<span>Hub</span> Auction
          </div>
        </div>
      </div>
    </>
  );
}

function Unsold({ player }: { player: AuctionPlayer }) {
  return (
    <>
      <Photo player={player} className="ao-card ao-desat" style={{ borderColor: "#6E7A94", boxShadow: "0 14px 32px rgba(0,0,0,.72)" }} />
      <div className="ao-unsold-stamp ao-num">UNSOLD</div>
      <div
        className="ao-bar"
        style={{
          gridTemplateColumns: "260px 660px 380px",
          background: "linear-gradient(135deg, #0B0E18 0%, #141827 100%)",
          border: "2px solid rgba(182,192,212,.30)",
          ["--trim" as string]: "#6E7A94",
        }}
      >
        <div />
        <div className="ao-info" style={{ justifyContent: "center", gap: 12, padding: "24px 28px", borderRight: "1px solid rgba(255,255,255,.12)" }}>
          <FitName text={player.name} base={50} className="ao-name" style={{ color: "#E6ECF5" }} />
          <div className="ao-meta">
            <span>{ROLE[player.role].toUpperCase()}</span>
            <span>•</span>
            <span>CATEGORY: {categoryOf(player)}</span>
          </div>
          <div className="ao-unsold-note">No bids for this player</div>
        </div>
        <div className="ao-final" style={{ background: "rgba(8,11,24,.72)" }}>
          <div className="ao-price-lbl" style={{ color: "#B6C0D4" }}>
            BASE PRICE
          </div>
          <div className="ao-num" style={{ fontSize: 62, fontWeight: 800, lineHeight: 0.95, marginTop: 4, color: "#E6ECF5" }}>
            {inr(player.basePrice)}
          </div>
          <div className="ao-mark" style={{ fontSize: 19, marginTop: 12 }}>
            Crics<span>Hub</span> Auction
          </div>
        </div>
      </div>
    </>
  );
}

function NextUp({ auction, player }: { auction: Auction; player: AuctionPlayer }) {
  const stats = statsOf(auction, player);
  return (
    <section className="ao-next">
      <Photo player={player} className="ao-thumb" />
      <div className="ao-next-info">
        <div className="ao-next-eyebrow">Next Player Coming Up</div>
        <div className="ao-row" style={{ gap: 12 }}>
          <FitName text={player.name} base={38} className="ao-next-name" />
          <span className="ao-next-role">{ROLE[player.role]}</span>
        </div>
        <div className="ao-next-meta">{[categoryOf(player), ...stats].join(" · ")}</div>
      </div>
      <div className="ao-next-base">
        <span className="ao-next-base-lbl">BASE PRICE</span>
        <span className="ao-next-base-val ao-num">{inr(player.basePrice)}</span>
      </div>
    </section>
  );
}

// ─── Sidebars ─────────────────────────────────────────────────────────────────

function Purses({ auction }: { auction: Auction }) {
  const sold = auction.players.filter((p) => p.status === "sold").length;
  const pool = auction.players.filter((p) => p.status !== "withdrawn").length;
  const max = auction.rules.maxSquad;
  const many = auction.teams.length > 7;
  return (
    <aside className="ao-side">
      <header className="ao-side-head">
        <div className="ao-row" style={{ gap: 14 }}>
          <div className="ao-crest">
            <Crest />
          </div>
          <div>
            <div className="ao-side-title ao-num">Team Purses</div>
            <div className="ao-side-sub">
              {inr(auction.rules.pursePerTeam)} purse · {auction.teams.length} teams
            </div>
          </div>
        </div>
        {auction.status === "live" && (
          <div className="ao-live" style={{ fontSize: 11, padding: "6px 12px" }}>
            <span className="ao-live-dot" />
            LIVE
          </div>
        )}
      </header>
      <div className="ao-list" style={{ gap: many ? 8 : 12 }}>
        {auction.teams.map((t) => {
          const budget = teamBudget(auction, t);
          const left = teamRemaining(auction, t.id);
          const bought = squadOf(auction, t.id).length;
          const color = t.color || DEFAULT_COLOR;
          return (
            <div key={t.id} className={many ? "ao-team ao-team-compact" : "ao-team"} style={{ ["--tc" as string]: color }}>
              <div className="ao-team-top">
                <div className="ao-row" style={{ gap: 14, minWidth: 0 }}>
                  <div className="ao-team-logo ao-num">{t.shortName}</div>
                  <div style={{ minWidth: 0 }}>
                    <div className="ao-team-name ao-num">{t.name}</div>
                    <div className="ao-team-squad">
                      {bought} / {max} players bought
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div className="ao-purse-val ao-num">{inr(left)}</div>
                  <span className="ao-purse-lbl">Purse left</span>
                </div>
              </div>
              <div className="ao-row" style={{ gap: 12 }}>
                <div className="ao-meter">
                  <div style={{ width: `${budget > 0 ? Math.max(0, Math.min(100, (left / budget) * 100)) : 0}%` }} />
                </div>
                <span className="ao-slots">{Math.max(0, max - bought)} slots left</span>
              </div>
            </div>
          );
        })}
      </div>
      <footer className="ao-side-foot">
        <div className="ao-mark" style={{ fontSize: 22 }}>
          Crics<span>Hub</span>
        </div>
        <div className="ao-foot-note">
          {sold} / {pool} players sold
        </div>
      </footer>
    </aside>
  );
}

function Squad({ auction, team }: { auction: Auction; team: AuctionTeam }) {
  const color = team.color || DEFAULT_COLOR;
  const players = squadOf(auction, team.id).sort((a, b) => (b.soldPrice ?? 0) - (a.soldPrice ?? 0));
  const max = auction.rules.maxSquad;
  const counts = { BAT: 0, BOWL: 0, AR: 0, WK: 0 } as Record<PlayerRole, number>;
  players.forEach((p) => counts[p.role]++);
  const LIMIT = 12;
  const shown = players.slice(0, LIMIT);
  const compact = shown.length > 7;
  return (
    <aside className="ao-side" style={{ width: 580, border: `2px solid ${color}`, boxShadow: `0 24px 60px rgba(4,6,16,.90), 0 0 32px ${color}40`, ["--tc" as string]: color, ["--trim" as string]: `linear-gradient(90deg, ${color}, #F5B700, ${color})` }}>
      <header className="ao-side-head" style={{ flexDirection: "column", alignItems: "stretch", gap: 16, padding: "24px 26px 18px" }}>
        <div className="ao-row" style={{ gap: 14 }}>
          <div className="ao-team-logo ao-num" style={{ width: 54, height: 54, fontSize: 24, boxShadow: `0 0 20px ${color}73` }}>
            {team.shortName}
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="ao-squad-title ao-num" style={{ fontSize: nameSize(team.name, 40) }}>
              {team.name}
            </div>
            <div className="ao-squad-sub">
              Squad roster • {players.length} / {max} players
            </div>
          </div>
        </div>
        <div className="ao-kpis">
          <div className="ao-kpi">
            <span className="ao-kpi-lbl">Total spent</span>
            <span className="ao-kpi-val ao-num">{inr(teamSpent(auction, team.id))}</span>
          </div>
          <div className="ao-kpi">
            <span className="ao-kpi-lbl">Purse left</span>
            <span className="ao-kpi-val ao-num">{inr(teamRemaining(auction, team.id))}</span>
          </div>
        </div>
      </header>
      <div className="ao-roles">
        {(["BAT", "BOWL", "AR", "WK"] as PlayerRole[]).map((r) => (
          <span key={r}>
            {ROLE_SHORT[r]}
            <strong>{counts[r]}</strong>
          </span>
        ))}
      </div>
      <div className="ao-list" style={{ gap: compact ? 7 : 10, justifyContent: shown.length < 5 ? "flex-start" : "space-between" }}>
        {shown.length === 0 && <div className="ao-empty">No players bought yet</div>}
        {shown.map((p, i) => (
          <div key={p.id} className={`ao-prow${i === 0 ? " ao-top" : ""}${compact ? " ao-prow-compact" : ""}`} style={shown.length < 5 ? { flex: "0 0 92px" } : undefined}>
            <div className="ao-row" style={{ gap: 14, minWidth: 0 }}>
              <Photo player={p} className="ao-avatar" />
              <div style={{ minWidth: 0 }}>
                <div className="ao-row" style={{ gap: 8 }}>
                  <span className="ao-pname ao-num">{p.name}</span>
                  {i === 0 && players.length > 1 && <span className="ao-toptag ao-num">TOP BUY</span>}
                </div>
                <div className="ao-prole">
                  {ROLE[p.role]}
                  {p.category && p.category.toUpperCase() !== ROLE[p.role].toUpperCase() ? ` • ${p.category}` : ""}
                </div>
              </div>
            </div>
            <div className="ao-pprice ao-num">{inr(p.soldPrice ?? 0)}</div>
          </div>
        ))}
      </div>
      <footer className="ao-side-foot">
        <div className="ao-mark" style={{ fontSize: 22 }}>
          Crics<span>Hub</span>
        </div>
        <div className="ao-foot-note" style={{ color: "#8FE4FF" }}>
          {players.length > LIMIT ? `+${players.length - LIMIT} more · ` : ""}
          {Math.max(0, max - players.length)} squad slots remaining
        </div>
      </footer>
    </aside>
  );
}

// ─── The overlay ───────────────────────────────────────────────────────────────

export function AuctionOverlay({ auction, overlay }: { auction: Auction; overlay: OverlayState }) {
  const { phase } = usePhase(auction);
  const squadTeam = overlay.widget === "squad" ? teamById(auction, overlay.squadTeamId) : undefined;
  const sidebar = overlay.widget === "purses" || !!squadTeam;
  // With a sidebar on air the lower-third moves into the space to its right.
  const area = sidebar ? { left: 640, width: 1260, scale: 0.96 } : { left: 0, width: 1920, scale: 1.15 };
  const stageStyle = { left: area.left + area.width / 2, ["--s" as string]: String(area.scale) } as React.CSSProperties;
  const showLower = overlay.lowerThird && phase.kind !== "none";

  return (
    <div className={`${num.variable} ${sans.variable} ao-root`}>
      <style>{CSS}</style>
      {overlay.widget === "purses" && <Purses key="purses" auction={auction} />}
      {squadTeam && <Squad key={`squad-${squadTeam.id}`} auction={auction} team={squadTeam} />}
      {showLower && phase.kind === "next" && (
        <div key={`next-${phase.player.id}-${sidebar}`} className="ao-stage ao-stage-next" style={stageStyle}>
          <NextUp auction={auction} player={phase.player} />
        </div>
      )}
      {showLower && phase.kind !== "next" && (
        <section
          key={`${phase.kind === "bidding" ? "block" : phase.kind}-${phase.player.id}-${sidebar}`}
          className={phase.kind === "sold" ? "ao-stage ao-stage-sold" : "ao-stage"}
          style={stageStyle}
          aria-label="Auction"
        >
          {phase.kind === "block" && <OnBlock auction={auction} player={phase.player} />}
          {phase.kind === "bidding" && <Bidding auction={auction} player={phase.player} />}
          {phase.kind === "sold" && <Sold auction={auction} player={phase.player} />}
          {phase.kind === "unsold" && <Unsold player={phase.player} />}
        </section>
      )}
    </div>
  );
}

const CSS = `
.ao-root { position: relative; width: 1920px; height: 1080px; overflow: hidden; pointer-events: none;
  font-family: var(--ao-sans), sans-serif; color: #F4F7FC; -webkit-font-smoothing: antialiased; }
.ao-root *, .ao-root *::before, .ao-root *::after { box-sizing: border-box; margin: 0; padding: 0; }
.ao-num { font-family: var(--ao-num), sans-serif; font-variant-numeric: tabular-nums; }
.ao-row { display: flex; align-items: center; gap: 10px; }

@keyframes aoSlideUp { 0% { opacity: 0; transform: translate(-50%, 90px) scale(var(--s)); } 100% { opacity: 1; transform: translate(-50%, 0) scale(var(--s)); } }
@keyframes aoHoldOut { 0%, 86% { opacity: 1; transform: translate(-50%, 0) scale(var(--s)); } 100% { opacity: 0; transform: translate(-50%, 110px) scale(var(--s)); } }
@keyframes aoNextIn { 0% { opacity: 0; transform: translate(-50%, 50px) scale(var(--s)); } 100% { opacity: 1; transform: translate(-50%, 0) scale(var(--s)); } }
@keyframes aoFlip { 0% { opacity: 0; transform: perspective(900px) rotateY(-75deg) scale(.92); } 100% { opacity: 1; transform: perspective(900px) rotateY(0) scale(1); } }
@keyframes aoSweep { 0% { transform: translateX(-140%) skewX(-22deg); } 45%, 100% { transform: translateX(240%) skewX(-22deg); } }
@keyframes aoPulse { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(1.45); opacity: .45; } }
@keyframes aoRoll { 0% { opacity: 0; transform: translateY(22px) scale(.94); } 65% { opacity: 1; transform: translateY(-4px) scale(1.04); } 100% { opacity: 1; transform: translateY(0) scale(1); } }
@keyframes aoUrgent { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
@keyframes aoSlam { 0% { opacity: 0; transform: scale(2.6) rotate(-18deg); } 65% { opacity: 1; transform: scale(.92) rotate(-7deg); } 100% { opacity: 1; transform: scale(1) rotate(-7deg); } }
@keyframes aoBurst { 0% { opacity: 0; transform: scale(.4); } 35% { opacity: .9; transform: scale(1.35); } 100% { opacity: 0; transform: scale(1.9); } }
@keyframes aoConfetti { 0% { opacity: 1; transform: translate(0,0) rotate(0) scale(1); } 100% { opacity: 0; transform: translate(var(--tx), var(--ty)) rotate(320deg) scale(.6); } }
@keyframes aoCalm { 0% { opacity: 0; transform: scale(1.18) rotate(-5deg); } 100% { opacity: 1; transform: scale(1) rotate(-5deg); } }
@keyframes aoDesat { 0% { filter: grayscale(0) brightness(1); } 100% { filter: grayscale(1) brightness(.72); } }
@keyframes aoSideIn { 0% { opacity: 0; transform: translateX(-60px); } 100% { opacity: 1; transform: translateX(0); } }

.ao-stage { position: absolute; bottom: 40px; width: 1300px; height: 300px; display: flex; align-items: flex-end;
  transform-origin: bottom center; animation: aoSlideUp 520ms cubic-bezier(.16,1,.3,1) both; }
.ao-stage-sold { animation: aoSlideUp 520ms cubic-bezier(.16,1,.3,1) both, aoHoldOut ${SOLD_MS}ms cubic-bezier(.22,1,.36,1) 520ms forwards; }
.ao-stage-next { width: 820px; height: 104px; animation: aoNextIn 420ms cubic-bezier(.16,1,.3,1) both; }

.ao-bar { width: 1300px; height: 236px; border-radius: 18px; position: relative; overflow: hidden; display: grid; align-items: stretch; z-index: 10;
  background: linear-gradient(135deg, #080B1A 0%, #11152C 55%, #1A1E3F 100%);
  border: 2px solid rgba(255,255,255,.16); box-shadow: 0 20px 50px rgba(4,6,16,.85), inset 0 1px 0 rgba(255,255,255,.18); }
.ao-bar::before { content: ""; position: absolute; top: 0; left: 0; right: 0; height: 4px; z-index: 5;
  background: var(--trim, linear-gradient(90deg, #207BBE 0%, #F5B700 55%, #207BBE 100%)); }

.ao-card { position: absolute; left: 24px; bottom: 18px; width: 220px; height: 280px; border-radius: 16px; overflow: hidden; z-index: 20;
  background: linear-gradient(160deg, #1E2450 0%, #090C1D 100%); border: 3px solid #207BBE;
  box-shadow: 0 14px 32px rgba(0,0,0,.72), 0 0 24px rgba(32,123,190,.45); animation: aoFlip 580ms cubic-bezier(.22,1,.36,1) 120ms both; }
.ao-card img, .ao-thumb img, .ao-avatar img { width: 100%; height: 100%; object-fit: cover; object-position: top center; display: block; }
.ao-card::after { content: ""; position: absolute; inset: 0; width: 55%; pointer-events: none;
  background: linear-gradient(90deg, transparent 0%, rgba(255,255,255,.28) 50%, transparent 100%); animation: aoSweep 3.8s ease-in-out infinite; }
.ao-desat { animation: aoFlip 580ms cubic-bezier(.22,1,.36,1) 120ms both, aoDesat 650ms ease-out 300ms forwards; }
.ao-initials { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; font-family: var(--ao-num), sans-serif;
  font-size: 76px; font-weight: 800; color: #F4F7FC; background: linear-gradient(145deg, #207BBE, #121636); }
.ao-thumb .ao-initials { font-size: 30px; }
.ao-avatar .ao-initials { font-size: 22px; background: linear-gradient(135deg, #207BBE, #11152C); }

.ao-info { padding: 24px 26px 20px 14px; display: flex; flex-direction: column; justify-content: space-between; border-right: 1px solid rgba(255,255,255,.14); min-width: 0; }
.ao-namerow { gap: 14px; flex-wrap: nowrap; min-width: 0; }
.ao-tag { font-size: 11px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; padding: 4px 10px; border-radius: 5px; }
.ao-tag-gold { background: rgba(245,183,0,.18); border: 1px solid #F5B700; color: #FFD24C; }
.ao-tag-blue { background: rgba(0,194,255,.18); border: 1px solid #00C2FF; color: #8FE4FF; }
.ao-tag-plain { background: rgba(255,255,255,.10); color: #F4F7FC; letter-spacing: .10em; font-size: 13px; }
.ao-name { font-family: var(--ao-num), sans-serif; font-weight: 800; line-height: .94; letter-spacing: .03em; text-transform: uppercase;
  color: #F4F7FC; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.ao-role { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 8px; background: #207BBE; color: #fff;
  font-size: 13px; font-weight: 800; letter-spacing: .10em; text-transform: uppercase; flex-shrink: 0; white-space: nowrap; }
.ao-category { display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px; border-radius: 7px; background: #1E2450; border-left: 4px solid #F5B700;
  font-size: 13px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; width: fit-content; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ao-category span { color: #FFD24C; }
.ao-stats { display: flex; align-items: center; gap: 10px; font-size: 13px; font-weight: 700; letter-spacing: .04em; color: #C6D1EB; text-transform: uppercase; white-space: nowrap; overflow: hidden; }
.ao-stat { display: inline-flex; align-items: center; gap: 10px; }
.ao-dot { width: 4px; height: 4px; border-radius: 50%; background: #F5B700; display: inline-block; }

.ao-price { padding: 22px 24px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start;
  background: linear-gradient(180deg, rgba(245,183,0,.10) 0%, rgba(8,11,26,.65) 100%); border-right: 1px solid rgba(255,255,255,.14); min-width: 0; }
.ao-price-lbl { font-size: 13px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; color: #FFD24C; margin-bottom: 4px; }
.ao-price-amt { font-size: 76px; font-weight: 800; line-height: .9; color: #F5B700; text-shadow: 0 4px 18px rgba(245,183,0,.28); white-space: nowrap; }
.ao-roll { animation: aoRoll 420ms cubic-bezier(.22,1,.36,1); }
.ao-note { margin-top: 12px; display: inline-flex; padding: 6px 12px; border-radius: 6px; background: rgba(255,255,255,.09);
  font-size: 13px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
.ao-leading { margin-top: 12px; display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 10px; max-width: 100%;
  background: color-mix(in srgb, var(--tc) 16%, transparent); border: 1.5px solid var(--tc); animation: aoRoll 420ms cubic-bezier(.22,1,.36,1); }
.ao-team-dot { width: 32px; height: 32px; border-radius: 50%; background: var(--tc); color: #060A12; display: flex; align-items: center; justify-content: center;
  font-size: 13px; font-weight: 800; flex-shrink: 0; }
.ao-leading-copy { display: flex; flex-direction: column; line-height: 1.1; min-width: 0; }
.ao-leading-lbl { font-size: 10px; font-weight: 800; letter-spacing: .14em; color: #8FE4FF; }
.ao-leading-name { font-family: var(--ao-num), sans-serif; font-size: 22px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; color: #fff;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.ao-brand { padding: 22px 20px; display: flex; flex-direction: column; align-items: center; justify-content: space-between; background: #060916; }
.ao-live { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 999px; background: rgba(229,72,77,.18);
  border: 1.5px solid #E5484D; font-size: 12px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: #fff; white-space: nowrap; }
.ao-live-dot { width: 9px; height: 9px; border-radius: 50%; background: #E5484D; animation: aoPulse 1.3s ease-in-out infinite; }
.ao-badge { display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; }
.ao-mark { font-family: var(--ao-num), sans-serif; font-size: 26px; font-weight: 800; letter-spacing: .04em; color: #fff; }
.ao-mark span { color: #8AC7F2; }
.ao-title { font-size: 11px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #FFD24C; max-width: 190px;
  overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }

.ao-timer { position: relative; width: 112px; height: 112px; display: flex; align-items: center; justify-content: center; }
.ao-urgent { animation: aoUrgent .5s ease-in-out infinite; }
.ao-timer-svg { width: 112px; height: 112px; transform: rotate(-90deg); }
.ao-timer-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.ao-timer-num { font-size: 40px; font-weight: 800; line-height: .9; }
.ao-timer-unit { font-size: 10px; font-weight: 800; letter-spacing: .12em; color: #C6D1EB; }
.ao-timer-going { font-size: 24px; font-weight: 800; letter-spacing: .06em; color: #FF6B6F; }

.ao-burst { position: absolute; left: 380px; bottom: 40px; width: 560px; height: 340px; border-radius: 50%; pointer-events: none; z-index: 1;
  animation: aoBurst 1.4s ease-out forwards; }
.ao-confetti { position: absolute; inset: -80px 0 0 0; pointer-events: none; z-index: 45; }
.ao-particle { position: absolute; width: 10px; height: 10px; border-radius: 2px; animation: aoConfetti 1.6s cubic-bezier(.16,1,.3,1) forwards; }
.ao-stamp { position: absolute; left: 146px; bottom: 112px; z-index: 40; padding: 8px 24px; border-radius: 10px; border: 4px solid #fff; color: #060A12;
  font-size: 54px; font-weight: 800; letter-spacing: .08em; line-height: .95; box-shadow: 0 12px 28px rgba(0,0,0,.65); transform: rotate(-7deg);
  animation: aoSlam 460ms cubic-bezier(.22,1,.36,1) 200ms both; }
.ao-soldto { display: flex; align-items: center; gap: 14px; padding: 12px 16px; border-radius: 12px; border: 2px solid; min-width: 0; }
.ao-team-badge { width: 46px; height: 46px; border-radius: 50%; color: #060A12; display: flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 800; flex-shrink: 0; }
.ao-soldto-text { font-family: var(--ao-num), sans-serif; font-size: 32px; font-weight: 800; text-transform: uppercase; color: #fff; line-height: 1.05;
  overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.ao-final { padding: 22px 26px; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center;
  background: linear-gradient(180deg, rgba(245,183,0,.18) 0%, rgba(8,11,26,.85) 100%); }
.ao-final-amt { font-size: 82px; font-weight: 800; line-height: .9; color: #F5B700; text-shadow: 0 4px 22px rgba(245,183,0,.45); white-space: nowrap; }

.ao-unsold-stamp { position: absolute; left: 128px; bottom: 112px; z-index: 35; padding: 8px 22px; border-radius: 8px; background: #2C3347; border: 3px solid #D1D8E6;
  color: #E6ECF5; font-size: 46px; font-weight: 800; letter-spacing: .10em; line-height: .95; box-shadow: 0 10px 24px rgba(0,0,0,.65); transform: rotate(-5deg);
  animation: aoCalm 420ms ease-out 200ms both; }
.ao-meta { display: flex; align-items: center; gap: 12px; font-size: 14px; font-weight: 700; letter-spacing: .06em; color: #B6C0D4; white-space: nowrap; overflow: hidden; }
.ao-unsold-note { padding: 8px 14px; border-radius: 8px; background: rgba(255,255,255,.06); border-left: 4px solid #6E7A94; font-size: 14px; font-weight: 700;
  letter-spacing: .04em; color: #B6C0D4; width: fit-content; text-transform: uppercase; }

.ao-next { position: relative; width: 820px; height: 104px; border-radius: 16px; display: grid; grid-template-columns: 96px 1fr 180px; align-items: center; overflow: hidden;
  background: linear-gradient(135deg, #080B1A 0%, #11152C 60%, #1A1E3F 100%); border: 2px solid rgba(255,255,255,.18); box-shadow: 0 18px 42px rgba(4,6,16,.85); }
.ao-next::before { content: ""; position: absolute; top: 0; left: 0; right: 0; height: 3px; background: linear-gradient(90deg, #207BBE, #F5B700, #207BBE); }
.ao-thumb { width: 74px; height: 82px; margin-left: 14px; border-radius: 10px; border: 2px solid #F5B700; background: #1A1E3F; overflow: hidden; }
.ao-next-info { padding: 0 18px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ao-next-eyebrow { font-size: 11px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; color: #FFD24C; }
.ao-next-name { font-family: var(--ao-num), sans-serif; font-weight: 800; line-height: .96; letter-spacing: .03em; text-transform: uppercase; color: #fff;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.ao-next-role { padding: 3px 10px; border-radius: 6px; background: #207BBE; font-size: 11px; font-weight: 800; letter-spacing: .10em; text-transform: uppercase; flex-shrink: 0; white-space: nowrap; }
.ao-next-meta { font-size: 12px; font-weight: 700; letter-spacing: .04em; color: #C6D1EB; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ao-next-base { height: 100%; padding: 0 22px; display: flex; flex-direction: column; justify-content: center; align-items: flex-end;
  background: rgba(245,183,0,.10); border-left: 1px solid rgba(255,255,255,.14); }
.ao-next-base-lbl { font-size: 10px; font-weight: 800; letter-spacing: .14em; color: #FFD24C; }
.ao-next-base-val { font-size: 38px; font-weight: 800; line-height: 1; color: #F5B700; }

.ao-side { position: absolute; left: 32px; top: 32px; bottom: 32px; width: 560px; border-radius: 20px; display: flex; flex-direction: column; overflow: hidden;
  background: linear-gradient(165deg, #070A18 0%, #10142B 55%, #191E40 100%); border: 2px solid rgba(255,255,255,.18);
  box-shadow: 0 24px 60px rgba(4,6,16,.90), inset 0 1px 0 rgba(255,255,255,.18); animation: aoSideIn 480ms cubic-bezier(.16,1,.3,1) both; }
.ao-side::before { content: ""; position: absolute; top: 0; left: 0; right: 0; height: 5px; z-index: 5; background: var(--trim, linear-gradient(90deg, #207BBE, #F5B700, #207BBE)); }
.ao-side-head { padding: 24px 26px 20px; background: #060916; border-bottom: 1px solid rgba(255,255,255,.14); display: flex; align-items: center; justify-content: space-between; }
.ao-crest { width: 44px; height: 44px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.ao-side-title { font-size: 36px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; line-height: .95; color: #fff; }
.ao-side-sub { font-size: 11px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #FFD24C; margin-top: 4px; }
.ao-list { flex: 1; padding: 18px 22px; display: flex; flex-direction: column; justify-content: space-between; min-height: 0; }
.ao-team { flex: 1; min-height: 0; padding: 14px 18px; border-radius: 14px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.14);
  border-left: 6px solid var(--tc); display: flex; flex-direction: column; justify-content: center; gap: 10px; box-shadow: 0 8px 20px rgba(4,6,16,.35); }
.ao-team-compact { padding: 8px 16px; gap: 6px; }
.ao-team-compact .ao-team-logo { width: 38px; height: 38px; font-size: 16px; }
.ao-team-compact .ao-team-name { font-size: 22px; }
.ao-team-compact .ao-purse-val { font-size: 28px; }
.ao-team-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.ao-team-logo { width: 46px; height: 46px; border-radius: 50%; background: var(--tc); color: #060A12; display: flex; align-items: center; justify-content: center;
  font-size: 20px; font-weight: 800; box-shadow: 0 0 16px rgba(0,0,0,.45); flex-shrink: 0; }
.ao-team-name { font-size: 28px; font-weight: 800; letter-spacing: .03em; text-transform: uppercase; color: #fff; line-height: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ao-team-squad { font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #C6D1EB; margin-top: 3px; }
.ao-purse-val { font-size: 36px; font-weight: 800; line-height: .92; color: #F5B700; white-space: nowrap; }
.ao-purse-lbl { display: block; font-size: 10px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #C6D1EB; margin-top: 2px; }
.ao-meter { flex: 1; height: 7px; border-radius: 999px; background: rgba(255,255,255,.12); overflow: hidden; }
.ao-meter > div { height: 100%; border-radius: 999px; background: var(--tc); transition: width .6s ease; }
.ao-slots { font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: #8AC7F2; white-space: nowrap; }
.ao-side-foot { padding: 14px 26px; background: #060916; border-top: 1px solid rgba(255,255,255,.14); display: flex; align-items: center; justify-content: space-between; }
.ao-foot-note { font-size: 11px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: #C6D1EB; }

.ao-squad-title { font-weight: 800; letter-spacing: .03em; text-transform: uppercase; line-height: .94; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ao-squad-sub { font-size: 12px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: #8FE4FF; margin-top: 4px; }
.ao-kpis { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.ao-kpi { padding: 10px 14px; border-radius: 10px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.12); display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.ao-kpi-lbl { font-size: 11px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: #C6D1EB; white-space: nowrap; }
.ao-kpi-val { font-size: 30px; font-weight: 800; color: #F5B700; line-height: 1; white-space: nowrap; }
.ao-roles { padding: 12px 26px; background: color-mix(in srgb, var(--tc) 8%, transparent); border-bottom: 1px solid rgba(255,255,255,.10); display: flex; align-items: center;
  justify-content: space-between; font-size: 12px; font-weight: 800; letter-spacing: .10em; text-transform: uppercase; color: #C6D1EB; }
.ao-roles strong { color: #fff; margin-left: 4px; }
.ao-prow { flex: 1; min-height: 0; padding: 12px 16px; border-radius: 14px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.14);
  border-left: 5px solid var(--tc); display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.ao-top { background: linear-gradient(90deg, rgba(245,183,0,.14) 0%, rgba(255,255,255,.06) 100%); border-color: rgba(245,183,0,.45); border-left: 5px solid #F5B700; }
.ao-avatar { width: 52px; height: 52px; border-radius: 12px; border: 2px solid rgba(255,255,255,.25); overflow: hidden; flex-shrink: 0; background: #11152C; }
.ao-pname { font-size: 28px; font-weight: 800; letter-spacing: .03em; text-transform: uppercase; color: #fff; line-height: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 300px; }
.ao-toptag { font-size: 12px; font-weight: 800; letter-spacing: .06em; padding: 2px 7px; border-radius: 4px; background: #F5B700; color: #060A12; flex-shrink: 0; }
.ao-prole { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #C6D1EB; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ao-pprice { font-size: 34px; font-weight: 800; color: #F5B700; line-height: 1; white-space: nowrap; }
.ao-prow-compact { padding: 6px 14px; }
.ao-prow-compact .ao-avatar { width: 38px; height: 38px; border-radius: 9px; }
.ao-prow-compact .ao-pname { font-size: 22px; }
.ao-prow-compact .ao-pprice { font-size: 26px; }
.ao-prow-compact .ao-prole { font-size: 10px; margin-top: 1px; }
.ao-empty { margin: auto; font-size: 16px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #C6D1EB; }
`;
