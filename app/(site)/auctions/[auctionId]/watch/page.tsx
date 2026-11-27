"use client";

import { Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Watch } from "@/app/components/auction/Watch";
import { Skeleton } from "@/app/components/ui";
import { useAuction } from "@/lib/auction/store";
import { AuctionLoadState } from "@/app/components/auction/chrome";

export default function WatchPage() {
  return (
    <Suspense fallback={<Skeleton className="m-8 h-40" />}>
      <WatchPageInner />
    </Suspense>
  );
}

/** Spectator view. `?screen=big` is the projector layout: no site chrome, readable from across the room. */
function WatchPageInner() {
  const params = useParams<{ auctionId: string }>();
  const bigScreen = useSearchParams().get("screen") === "big";
  const auction = useAuction(params.auctionId);
  if (!auction) return <AuctionLoadState auctionId={params.auctionId} notFound={auction === null} />;
  return <Watch auction={auction} bigScreen={bigScreen} />;
}
