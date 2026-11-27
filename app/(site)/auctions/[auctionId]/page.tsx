"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { AuctionAdmin } from "@/app/components/auction/AuctionAdmin";
import { Watch } from "@/app/components/auction/Watch";
import { Skeleton } from "@/app/components/ui";
import { useAuction } from "@/lib/auction/store";
import { AuctionLoadState } from "@/app/components/auction/chrome";

export default function AuctionPage() {
  return (
    <Suspense fallback={<Skeleton className="m-8 h-40" />}>
      <AuctionPageInner />
    </Suspense>
  );
}

function AuctionPageInner() {
  const params = useParams<{ auctionId: string }>();
  const auction = useAuction(params.auctionId);
  if (!auction) return <AuctionLoadState auctionId={params.auctionId} notFound={auction === null} notFoundDescription="It may have been deleted, or it is private." />;
  // Viewers and registered players see the room view; setup and management are the auctioneer's.
  return auction.role === "auctioneer" ? <AuctionAdmin auction={auction} /> : <Watch auction={auction} />;
}
