"use client";

import { useEffect, useState } from "react";
import { AuctionOverlay } from "@/app/components/auction/overlay/AuctionOverlay";
import { useStreamAuction, useStreamOverlay } from "@/lib/auction/store";

const W = 1920;
const H = 1080;

/** While loading, or when the link is off, nothing shows: a blank transparent frame never looks broken on air. */
export function OverlayScreen({ token }: { token: string }) {
  const auction = useStreamAuction(token);
  const overlay = useStreamOverlay(token);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  if (!auction || auction.status === "cancelled") return null;
  return (
    <div style={{ position: "fixed", left: 0, top: 0, width: W, height: H, transform: `scale(${scale})`, transformOrigin: "top left" }}>
      <AuctionOverlay auction={auction} overlay={overlay} />
    </div>
  );
}
