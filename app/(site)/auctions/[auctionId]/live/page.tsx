"use client";

import { useParams } from "next/navigation";
import { LiveConsole } from "@/app/components/auction/LiveConsole";
import { Watch } from "@/app/components/auction/Watch";
import { useAuction } from "@/lib/auction/store";
import { AuctionLoadState } from "@/app/components/auction/chrome";

export default function LivePage() {
  const params = useParams<{ auctionId: string }>();
  const auction = useAuction(params.auctionId);
  if (!auction) return <AuctionLoadState auctionId={params.auctionId} notFound={auction === null} />;
  // Only the auctioneer runs the console; everyone else gets the spectator view.
  if (auction.role !== "auctioneer") return <Watch auction={auction} />;
  return <LiveConsole auction={auction} />;
}
