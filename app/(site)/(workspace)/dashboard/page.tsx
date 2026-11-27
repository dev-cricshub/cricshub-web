"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchUserMatches } from "@/lib/api";
import { ghostBtn, primaryBtn, secondaryBtn } from "@/app/components/layout/appStyles";
import { WorkspacePage, useWorkspaceUser } from "@/app/components/layout/Workspace";
import { Alert, ButtonLink, Skeleton, useToast, cn } from "@/app/components/ui";
import { formatWhen } from "@/lib/auction/format";
import { readPendingInvite, type PendingInvite } from "@/lib/auction/invite";
import { auctionService, useAuctionList } from "@/lib/auction/store";
import type { AuctionListItem, MyRegistration } from "@/lib/auction/types";
import { REGISTRATION_STATUS_LABEL, STATUS_LABEL } from "@/lib/auction/types";

/*
 * Home: where every sign-in lands. It answers three questions in order: what needs me now, what can I
 * start, and what have I got. Stream Studio and Auctions are introduced as the two things to start;
 * players who only registered for an auction find their registrations here too. Full lists live on
 * /stream, /auctions and /auctions/registrations.
 */

// Only the fields Home reads from MatchResponse (see /stream for the full shape).
interface MatchSummary {
  id: string;
  team1: { name: string };
  team2: { name: string };
  tournamentResponse: { name: string } | null;
  venue: string;
  status: string;
}

const isLiveAuction = (a: AuctionListItem) => a.status === "live" || a.status === "paused";
const isSetupAuction = (a: AuctionListItem) => a.status === "draft" || a.status === "scheduled";


/** What a draft still needs, from the fields the list carries. Mirrors the admin's setup order. */
function setupChecklist(a: AuctionListItem) {
  const items = [
    { done: a.name.trim() !== "" && a.name !== "Untitled auction", todo: "name your auction" },
    { done: a.teamCount >= 2, todo: "add at least 2 teams" },
    { done: a.playerCount > 0, todo: "add players or open registration" },
    { done: a.status === "scheduled", todo: "review and schedule it" },
  ];
  return { done: items.filter((i) => i.done).length, total: items.length, next: items.find((i) => !i.done)?.todo };
}

interface NextStep {
  title: string;
  sub: string;
  cta: string;
  href: string;
  live?: boolean;
  progress?: { done: number; total: number };
}

/** The single most useful thing to do next: live work first, then unfinished setup, then what's coming up. */
function pickNextStep(matches: MatchSummary[], auctions: AuctionListItem[]): NextStep | null {
  const liveAuction = auctions.find(isLiveAuction);
  if (liveAuction) {
    const paused = liveAuction.status === "paused";
    return {
      title: `${liveAuction.name} is ${paused ? "paused" : "live"}`,
      sub: `Auction · ${liveAuction.playerCount} players · ${liveAuction.teamCount} teams`,
      cta: paused ? "Resume" : "Open live room",
      href: `/auctions/${liveAuction.id}/live`,
      live: true,
    };
  }
  const liveMatch = matches.find((m) => m.status === "Live");
  if (liveMatch) {
    return {
      title: `${liveMatch.team1.name} v ${liveMatch.team2.name} is live`,
      sub: `Stream · ${liveMatch.tournamentResponse?.name ?? (liveMatch.venue || "Individual match")}`,
      cta: "Open controls",
      href: `/stream/${liveMatch.id}`,
      live: true,
    };
  }
  const draft = auctions.find((a) => a.status === "draft");
  if (draft) {
    const check = setupChecklist(draft);
    return {
      title: `Finish setting up ${draft.name}`,
      sub: [check.next && `Next: ${check.next}`, draft.startsAt && `auction on ${formatWhen(draft.startsAt, draft.timezone)}`].filter(Boolean).join(" · "),
      cta: "Continue setup",
      href: `/auctions/${draft.id}`,
      progress: check,
    };
  }
  const scheduled = auctions.find((a) => a.status === "scheduled");
  if (scheduled) {
    return {
      title: `${scheduled.name} is coming up`,
      sub: `${scheduled.startsAt ? formatWhen(scheduled.startsAt, scheduled.timezone) : "Date not set"} · ${scheduled.teamCount} teams · ${scheduled.playerCount} players`,
      cta: "Open",
      href: `/auctions/${scheduled.id}`,
    };
  }
  return null;
}

export default function HomePage() {
  const router = useRouter();
  const toast = useToast();
  const auctions = useAuctionList();
  const user = useWorkspaceUser();
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [registrations, setRegistrations] = useState<MyRegistration[] | null>(null);
  const [invite, setInvite] = useState<PendingInvite | null>(null);
  const [creating, setCreating] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    setInvite(readPendingInvite());
    if (!userId) return;
    fetchUserMatches(userId)
      .then((rows) => setMatches(rows as MatchSummary[]))
      .catch(() => setMatches([]));
    void auctionService.myRegistrations().then((r) => setRegistrations(r.ok ? r.value : []));
  }, [userId]);

  const createAuction = async () => {
    if (creating) return;
    setCreating(true);
    const result = await auctionService.createDraft();
    setCreating(false);
    if (!result.ok) toast(result.error, { tone: "error" });
    else router.push(`/auctions/${result.value.id}`);
  };

  // Live first, then setup in progress, then everything else by most recently touched.
  const rank = (a: AuctionListItem) => (isLiveAuction(a) ? 0 : isSetupAuction(a) ? 1 : 2);
  const myAuctions = (auctions ?? [])
    .filter((a) => !a.archived && a.status !== "cancelled")
    .sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt));
  const myMatches = [...(matches ?? [])].sort((a, b) => rankMatch(a) - rankMatch(b));
  const next = matches && auctions ? pickNextStep(matches, myAuctions) : null;
  const firstName = user?.name.split(/\s+/)[0];

  return (
    <WorkspacePage
      title={user ? `Welcome, ${firstName}` : <Skeleton className="h-6 w-40" />}
      description="Stream the matches you score and run player auctions for your league."
    >
      {invite && (
        <Alert
          tone="info"
          icon="ri-user-add-line"
          title={`Finish registering${invite.auctionName ? ` for ${invite.auctionName}` : ""}`}
          action={
            <ButtonLink href={`/join/${invite.code}`} size="sm" className="w-full sm:w-auto">
              Continue registration
            </ButtonLink>
          }
        >
          You opened a player invite before signing in.
        </Alert>
      )}

      {next && <NextStepRow step={next} />}

      <section className="flex flex-col gap-3" aria-label="Start something">
        <h2 className="text-[13px] font-medium text-fg-muted">Start</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <Tile
            icon="ri-broadcast-line"
            title="Stream Studio"
            body="Put a live score overlay on your YouTube stream. It updates by itself on every ball you score in the app."
            actions={
              <>
                <Link href="/stream" className={primaryBtn}>
                  Open Stream Studio
                </Link>
                <Link href="/pricing" className={ghostBtn}>
                  Overlay plans
                </Link>
              </>
            }
          />
          <Tile
            icon="ri-auction-line"
            title="Auctions"
            body="Run an IPL-style player auction. Players register with a link, owners bid live, and squads go to your tournament."
            actions={
              <>
                <button type="button" onClick={createAuction} disabled={creating} className={primaryBtn}>
                  <i className={cn(creating ? "ri-loader-4-line animate-spin" : "ri-add-line", "text-sm")} aria-hidden />
                  New auction
                </button>
                <Link href="/auctions" className={ghostBtn}>
                  All auctions
                </Link>
              </>
            }
          />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <ListCard
          title="Your auctions"
          href="/auctions"
          loading={auctions == null}
          empty="No auctions yet. Create one to add teams, register players and run the bidding."
          rows={myAuctions.slice(0, 4).map((a) => ({
            key: a.id,
            href: isLiveAuction(a) ? `/auctions/${a.id}/live` : `/auctions/${a.id}`,
            title: a.name,
            meta: `${a.teamCount} teams · ${a.playerCount} players`,
            status: STATUS_LABEL[a.status],
            tone: isLiveAuction(a) ? "live" : a.status === "completed" ? "ok" : "idle",
          }))}
        />
        <ListCard
          title="Your matches"
          href="/stream"
          loading={matches == null}
          empty="No matches yet. Create one in the CricsHub app and it shows up here, ready to stream."
          rows={myMatches.slice(0, 4).map((m) => ({
            key: m.id,
            href: `/stream/${m.id}`,
            title: `${m.team1.name} v ${m.team2.name}`,
            meta: m.tournamentResponse?.name ?? (m.venue || "Individual match"),
            status: m.status,
            tone: m.status === "Live" ? "live" : m.status === "Completed" ? "ok" : "idle",
          }))}
        />
      </div>

      {registrations && registrations.length > 0 && (
        <ListCard
          title="Auctions you registered for"
          href="/auctions/registrations"
          loading={false}
          empty=""
          rows={registrations.slice(0, 3).map((r) => ({
            key: r.id,
            href: r.status === "approved" || r.auctionStatus === "live" ? `/auctions/${r.auctionId}/watch` : "/auctions/registrations",
            title: r.auctionName,
            meta: r.soldToTeam ? `Sold to ${r.soldToTeam}` : r.tournament || "Player registration",
            status: REGISTRATION_STATUS_LABEL[r.status],
            tone: r.status === "approved" ? "ok" : r.status === "rejected" ? "bad" : "idle",
          }))}
        />
      )}

      <Link href="/pricing" className="group flex items-center gap-3 rounded-xl border border-line px-4 py-3 transition-colors hover:bg-surface">
        <i className="ri-vip-crown-line text-base text-fg-subtle" aria-hidden />
        <span className="min-w-0 flex-1 text-[13px] text-fg-muted">
          {user?.hasSubscription ? (
            <>
              <span className="font-medium text-fg">Active plan.</span> Premium overlay bundles unlock on every match you stream.
            </>
          ) : (
            <>
              <span className="font-medium text-fg">Free plan.</span> The standard overlay is free. Premium bundles start at ₹49 per match.
            </>
          )}
        </span>
        <span className="text-[13px] text-fg-subtle transition-colors group-hover:text-fg">{user?.hasSubscription ? "Manage" : "See plans"} →</span>
      </Link>
    </WorkspacePage>
  );
}

/** Live matches first, then upcoming, then finished. */
const rankMatch = (m: MatchSummary) => (m.status === "Live" ? 0 : m.status === "Upcoming" ? 1 : 2);

// ─── Building blocks ──────────────────────────────────────────────────────

function NextStepRow({ step }: { step: NextStep }) {
  return (
    <section aria-label="Next step" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className={cn("h-2 w-2 flex-shrink-0 rounded-full", step.live ? "animate-pulse bg-live motion-reduce:animate-none" : "bg-accent")} aria-hidden />
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-[13px] font-medium text-fg">{step.title}</span>
          <span className="truncate text-xs text-fg-subtle">
            {step.progress ? `${step.progress.done} of ${step.progress.total} steps done · ` : ""}
            {step.sub}
          </span>
        </div>
      </div>
      <Link href={step.href} className={primaryBtn}>
        {step.cta}
        <i className="ri-arrow-right-line text-sm" aria-hidden />
      </Link>
    </section>
  );
}

function Tile({ icon, title, body, actions }: { icon: string; title: string; body: string; actions: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-surface-2 text-fg-muted">
          <i className={cn(icon, "text-base")} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-sm font-medium text-fg">{title}</h3>
          <p className="text-[13px] leading-relaxed text-fg-subtle">{body}</p>
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-1.5">{actions}</div>
    </div>
  );
}

interface Row {
  key: string;
  href: string;
  title: string;
  meta: string;
  status: string;
  tone: "live" | "ok" | "bad" | "idle";
}

function ListCard({ title, href, rows, loading, empty }: { title: string; href: string; rows: Row[]; loading: boolean; empty: string }) {
  const dot = { live: "bg-live", ok: "bg-success", bad: "bg-danger", idle: "bg-fg-subtle" };
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-[13px] font-medium text-fg-muted">{title}</h2>
        <Link href={href} className="text-xs text-fg-subtle hover:text-fg">
          View all
        </Link>
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {loading ? (
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
          </div>
        ) : rows.length === 0 ? (
          <p className="px-4 py-6 text-center text-[13px] text-fg-subtle">{empty}</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.key}>
                <Link href={r.href} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-2/50">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[13px] font-medium text-fg">{r.title}</span>
                    <span className="truncate text-xs text-fg-subtle">{r.meta}</span>
                  </span>
                  <span className="flex flex-shrink-0 items-center gap-1.5 text-xs text-fg-muted">
                    <span className={cn("h-1.5 w-1.5 rounded-full", dot[r.tone])} aria-hidden />
                    {r.status}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
