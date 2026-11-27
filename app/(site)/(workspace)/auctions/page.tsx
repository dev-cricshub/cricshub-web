"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ghostBtn, primaryBtn, secondaryBtn } from "@/app/components/layout/appStyles";
import { WorkspacePage } from "@/app/components/layout/Workspace";
import { ConfirmDialog, Select } from "@/app/components/auction/chrome";
import {
  Alert,
  Button,
  ButtonLink,
  Input,
  Skeleton,
  cn,
  useToast,
} from "@/app/components/ui";
import { formatWhen } from "@/lib/auction/format";
import { readPendingInvite, type PendingInvite } from "@/lib/auction/invite";
import { auctionService, useAuctionList, useAuctionListError } from "@/lib/auction/store";
import type { AuctionListItem } from "@/lib/auction/types";
import { STATUS_LABEL } from "@/lib/auction/types";


type SortKey = "updated" | "starts" | "name";

/** Auctions used to be kept in this browser only; they were never sent to CricsHub. */
const LEGACY_KEY = "cricshub.auctions.v1";

/** Stages the organiser thinks in; "live" covers paused too. */
type StageFilter = "all" | "setup" | "scheduled" | "live" | "completed" | "cancelled" | "archived";
const STAGES: { key: StageFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "setup", label: "Setting up" },
  { key: "scheduled", label: "Scheduled" },
  { key: "live", label: "Live" },
  { key: "completed", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
  { key: "archived", label: "Archived" },
];
function inStage(a: AuctionListItem, stage: StageFilter): boolean {
  if (stage === "archived") return a.archived;
  if (a.archived) return false;
  if (stage === "all") return true;
  if (stage === "setup") return a.status === "draft";
  if (stage === "live") return a.status === "live" || a.status === "paused";
  return a.status === stage;
}
const HOUR = 3_600_000;
type NeedsYou = { a: AuctionListItem; tone: "warning" | "info"; note: string; cta: string; href: string };

export default function AuctionsPage() {
  const list = useAuctionList();
  const listError = useAuctionListError();
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StageFilter>("all");
  const [sort, setSort] = useState<SortKey>("updated");
  const [page, setPage] = useState(0);
  const [pending, setPending] = useState<AuctionListItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [invite, setInvite] = useState<PendingInvite | null>(null);
  const [legacy, setLegacy] = useState(false);

  useEffect(() => {
    setInvite(readPendingInvite());
    try {
      setLegacy(localStorage.getItem(LEGACY_KEY) != null);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const filtered = useMemo(() => {
    if (!list) return [];
    const q = query.trim().toLowerCase();
    const rows = list.filter((a) => {
      if (!inStage(a, status)) return false;
      if (!q) return true;
      return `${a.name} ${a.tournament}`.toLowerCase().includes(q);
    });
    rows.sort((a, b) => {
      if (sort === "name") return a.name.localeCompare(b.name);
      if (sort === "starts") return a.startsAt.localeCompare(b.startsAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    return rows;
  }, [list, query, status, sort]);

  const pageSize = 6;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  const slice = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const stageCount = (stage: StageFilter) => list?.filter((a) => inStage(a, stage)).length ?? 0;
  // "Happening now": live or paused. "Needs you": scheduled soon (or overdue), and drafts missing teams or players.
  const happening = (list ?? []).filter((a) => !a.archived && (a.status === "live" || a.status === "paused"));
  const nowMs = Date.now();
  const needsYou = (list ?? [])
    .filter((a) => !a.archived)
    .flatMap((a): NeedsYou[] => {
      if (a.status === "scheduled") {
        const at = a.startsAt ? new Date(a.startsAt).getTime() : NaN;
        if (Number.isFinite(at) && at - nowMs < 48 * HOUR) {
          return [{ a, tone: "warning", note: at < nowMs ? "Start time has passed" : `Starts ${formatWhen(a.startsAt, a.timezone)}`, cta: "Open and start", href: `/auctions/${a.id}/live` }];
        }
        return [];
      }
      if (a.status === "draft") {
        if (a.teamCount < 2) return [{ a, tone: "info", note: "Needs at least 2 teams", cta: "Add teams", href: `/auctions/${a.id}?section=teams` }];
        if (a.playerCount === 0) return [{ a, tone: "info", note: "No players yet", cta: "Add players", href: `/auctions/${a.id}?section=players` }];
        return [{ a, tone: "info", note: `${a.teamCount} teams · ${a.playerCount} players`, cta: "Review and schedule", href: `/auctions/${a.id}` }];
      }
      return [];
    })
    .slice(0, 3);

  const create = async () => {
    if (creating) return;
    setCreating(true);
    const result = await auctionService.createDraft();
    setCreating(false);
    if (!result.ok) toast(result.error, { tone: "error" });
    else router.push(`/auctions/${result.value.id}`);
  };

  return (
    <>
      <WorkspacePage
        title="Auctions"
        description="Set up a player auction, run it from the live room, and keep squads and purses in one place."
        actions={
          <>
            <Link href="/auctions/registrations" className={ghostBtn}>
              My registrations
            </Link>
            <button type="button" onClick={create} disabled={creating} className={primaryBtn}>
              <i className="ri-add-line text-sm" aria-hidden />
              New auction
            </button>
          </>
        }
      >
        {invite && (
          <Alert
            tone="info"
            title={`Finish registering${invite.auctionName ? ` for ${invite.auctionName}` : ""}`}
            action={
              <ButtonLink href={`/join/${invite.code}`} size="sm">
                Continue
              </ButtonLink>
            }
          >
            You opened a player invite before signing in.
          </Alert>
        )}
        {legacy && (
          <Alert
            tone="warning"
            title="Auctions saved in this browser aren't used any more"
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  try {
                    localStorage.removeItem(LEGACY_KEY);
                  } catch {
                    /* ignore */
                  }
                  setLegacy(false);
                }}
              >
                Dismiss
              </Button>
            }
          >
            Auctions now live on your CricsHub account, so they work on every device. Anything you set up in this browser before needs to be created again.
          </Alert>
        )}

        {happening.map((a) => (
          <section key={a.id} aria-label="Happening now" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="h-2 w-2 flex-shrink-0 animate-pulse rounded-full bg-live motion-reduce:animate-none" aria-hidden />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-[13px] font-medium text-fg">
                  {a.name} is {a.status === "paused" ? "paused" : "live"}
                </span>
                <span className="text-xs text-fg-subtle">
                  {a.teamCount} teams · {a.playerCount} players
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Link href={`/auctions/${a.id}/watch?screen=big`} className={ghostBtn}>
                <i className="ri-tv-2-line text-sm" aria-hidden />
                Big screen
              </Link>
              <Link href={`/auctions/${a.id}/live`} className={primaryBtn}>
                {a.status === "paused" ? "Resume" : "Open live room"}
              </Link>
            </div>
          </section>
        ))}

        {needsYou.length > 0 && (
          <section aria-label="Needs you" className="flex flex-col gap-3">
            <h2 className="text-[13px] font-medium text-fg-muted">Needs you</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {needsYou.map(({ a, tone, note, cta, href }) => (
                <Link key={a.id} href={href} className="flex min-w-0 flex-col gap-1 rounded-xl border border-line bg-surface p-4 transition-colors hover:bg-surface-2/50">
                  <span className="truncate text-[13px] font-medium text-fg">{a.name}</span>
                  <span className={cn("text-xs", tone === "warning" ? "text-warning-soft-fg" : "text-fg-subtle")}>{note}</span>
                  <span className="mt-2 text-xs font-medium text-primary-soft-fg">{cta} →</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by stage">
            {STAGES.filter((st) => st.key === "all" || st.key === status || stageCount(st.key) > 0).map((st) => (
              <button
                key={st.key}
                type="button"
                aria-pressed={status === st.key}
                onClick={() => {
                  setStatus(st.key);
                  setPage(0);
                }}
                className={cn(
                  "h-8 rounded-lg px-2.5 text-[13px] transition-colors",
                  status === st.key ? "bg-surface-2 font-medium text-fg" : "text-fg-muted hover:bg-surface-2/60 hover:text-fg",
                )}
              >
                {st.label}
                {list && <span className="ml-1.5 text-xs tabular-nums text-fg-subtle">{stageCount(st.key)}</span>}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Input
              icon="ri-search-line"
              placeholder="Search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              aria-label="Search auctions"
              className="sm:w-52"
            />
            <Select aria-label="Sort auctions" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="!h-10 sm:max-w-[160px]">
              <option value="updated">Recently updated</option>
              <option value="starts">Auction date</option>
              <option value="name">Name</option>
            </Select>
          </div>
        </div>

        {listError.error && (
          <Alert
            tone="danger"
            title="Couldn't load your auctions"
            action={
              <Button size="sm" variant="outline" icon="ri-refresh-line" onClick={listError.retry}>
                Try again
              </Button>
            }
          >
            {listError.error}
          </Alert>
        )}
        {list == null ? (
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : slice.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-5 py-14 text-center">
            <i className="ri-auction-line text-xl text-fg-subtle" aria-hidden />
            <span className="text-sm font-medium text-fg">{list.length === 0 ? (listError.error ? "Nothing to show" : "No auctions yet") : "Nothing matches"}</span>
            <span className="max-w-[340px] text-[13px] text-fg-subtle">
              {list.length === 0 ? "Create an auction to add teams, register players, and run the bidding." : "Try a different search or stage."}
            </span>
            {list.length === 0 && (
              <button type="button" onClick={create} className={cn(primaryBtn, "mt-2")}>
                <i className="ri-add-line text-sm" aria-hidden />
                New auction
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {slice.map((auction) => (
              <li key={auction.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                <Link href={`/auctions/${auction.id}`} className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[13px] font-medium text-fg">{auction.name}</span>
                  <span className="truncate text-xs text-fg-subtle">
                    {auction.tournament || "No tournament"} · {formatWhen(auction.startsAt, auction.timezone)} · {auction.teamCount} teams · {auction.playerCount} players
                  </span>
                </Link>
                <span className="flex items-center gap-1.5 text-xs text-fg-muted sm:w-24">
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      auction.status === "live" ? "bg-live" : auction.status === "paused" ? "bg-warning" : auction.status === "completed" ? "bg-success" : auction.status === "scheduled" ? "bg-accent" : "bg-fg-subtle",
                    )}
                    aria-hidden
                  />
                  {auction.archived ? "Archived" : STATUS_LABEL[auction.status]}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {auction.status === "draft" && (
                    <Link href={`/auctions/${auction.id}`} className={secondaryBtn}>
                      Continue setup
                    </Link>
                  )}
                  {auction.status === "scheduled" && (
                    <>
                      <Link href={`/auctions/${auction.id}`} className={ghostBtn}>
                        Edit
                      </Link>
                      <button
                        type="button"
                        className={primaryBtn}
                        onClick={async () => {
                          const result = await auctionService.start(auction.id);
                          if (result.ok) router.push(`/auctions/${auction.id}/live`);
                          // Pending registrations need a decision; the console asks what to do with them.
                          else if (result.code === "REGISTRATIONS_PENDING") router.push(`/auctions/${auction.id}/live`);
                          else toast(result.error, { tone: "error" });
                        }}
                      >
                        Start
                      </button>
                    </>
                  )}
                  {(auction.status === "live" || auction.status === "paused") && (
                    <Link href={`/auctions/${auction.id}/live`} className={primaryBtn}>
                      {auction.status === "paused" ? "Resume" : "Open live room"}
                    </Link>
                  )}
                  {auction.status === "completed" && (
                    <Link href={`/auctions/${auction.id}?section=results`} className={secondaryBtn}>
                      View results
                    </Link>
                  )}
                  {!auction.archived && auction.status !== "live" && auction.status !== "paused" && (
                    <button type="button" className={ghostBtn} onClick={() => setPending(auction)}>
                      Archive
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {filtered.length > pageSize && (
          <div className="flex items-center justify-between text-[13px] text-fg-muted">
            <span>
              {safePage * pageSize + 1}–{Math.min(filtered.length, (safePage + 1) * pageSize)} of {filtered.length}
            </span>
            <div className="flex gap-2">
              <button type="button" className={secondaryBtn} disabled={safePage === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                Previous
              </button>
              <button type="button" className={secondaryBtn} disabled={safePage >= pages - 1} onClick={() => setPage((p) => p + 1)}>
                Next
              </button>
            </div>
          </div>
        )}
      </WorkspacePage>

      <ConfirmDialog
        open={!!pending}
        title="Archive this auction?"
        body="Archived auctions leave the active list. Their results and history stay available under the Archived filter."
        confirmLabel="Archive"
        onClose={() => setPending(null)}
        onConfirm={async () => {
          if (!pending) return;
          const result = await auctionService.archive(pending.id);
          if (!result.ok) toast(result.error, { tone: "error" });
          else toast("Auction archived.", { tone: "success" });
          setPending(null);
        }}
      />
    </>
  );
}
