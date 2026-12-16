"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { primaryBtn, secondaryBtn } from "@/app/components/layout/appStyles";
import RegistrationFee from "@/app/components/auction/RegistrationFee";
import { WorkspacePage } from "@/app/components/layout/Workspace";
import { AuctionStatusBadge } from "@/app/components/auction/chrome";
import { Alert, Badge, Modal, Skeleton } from "@/app/components/ui";
import { formatWhen, inr } from "@/lib/auction/format";
import { auctionService } from "@/lib/auction/store";
import type { MyRegistration } from "@/lib/auction/types";
import { myRegistrationLabel } from "@/lib/auction/types";

/** Every auction the signed-in player registered for, newest first. */
export default function MyRegistrationsPage() {
  const [items, setItems] = useState<MyRegistration[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [paying, setPaying] = useState<MyRegistration | null>(null);

  const load = useCallback(
    () =>
      auctionService.myRegistrations().then((result) => {
        if (result.ok) setItems(result.value);
        else setError(result.error);
      }),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <WorkspacePage title="My registrations" description="Auctions you registered for as a player.">
      {error ? (
        <Alert tone="danger">{error}</Alert>
      ) : items == null ? (
        <Skeleton className="h-24 w-full" />
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-5 py-14 text-center">
          <i className="ri-user-add-line text-xl text-fg-subtle" aria-hidden />
          <span className="text-sm font-medium text-fg">No registrations yet</span>
          <span className="max-w-[340px] text-[13px] text-fg-subtle">Open an invite link from an organiser to register for their auction.</span>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {items.map((r) => {
            const live = r.auctionStatus === "live" || r.auctionStatus === "paused";
            return (
              <li key={r.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[13px] font-medium text-fg">{r.auctionName}</span>
                    <AuctionStatusBadge status={r.auctionStatus} />
                    <Badge tone={r.status === "approved" ? "success" : r.status === "rejected" ? "danger" : r.status === "pending" ? "warning" : "neutral"}>
                      {myRegistrationLabel(r)}
                    </Badge>
                  </span>
                  <span className="text-xs text-fg-subtle">
                    {r.tournament || "No tournament"}
                    {r.startsAt ? ` · ${formatWhen(r.startsAt, r.timezone)}` : ""}
                  </span>
                  {r.soldToTeam && (
                    <span className="text-xs text-fg-muted">
                      Sold to {r.soldToTeam}
                      {r.soldPrice != null ? ` for ${inr(r.soldPrice)}` : ""}
                    </span>
                  )}
                  {r.status === "rejected" && r.reason && <span className="text-xs text-fg-muted">{r.reason}</span>}
                </div>
                {r.payment?.payable && (
                  <button type="button" className={primaryBtn} onClick={() => setPaying(r)}>
                    Pay {inr(r.payment.amount)}
                  </button>
                )}
                {(r.status === "approved" || live) && (
                  <Link href={`/auctions/${r.auctionId}/watch`} className={live ? primaryBtn : secondaryBtn}>
                    {live ? "Watch live" : "Open"}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Modal open={!!paying} onClose={() => setPaying(null)} title={paying?.auctionName ?? ""} size="sm">
        {paying && (
          <RegistrationFee
            registration={paying}
            onPaid={() => {
              setPaying(null);
              void load();
            }}
          />
        )}
      </Modal>
    </WorkspacePage>
  );
}
