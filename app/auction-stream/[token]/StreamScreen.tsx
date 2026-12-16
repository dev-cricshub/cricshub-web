"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Watch } from "@/app/components/auction/Watch";
import { useStreamAuction } from "@/lib/auction/store";

/** What OBS and vMix show. While loading it stays a plain dark frame, so nothing odd goes on air. */
export function StreamScreen({ token, spectator }: { token: string; spectator: boolean }) {
  const auction = useStreamAuction(token);
  if (auction && auction.status !== "cancelled") {
    if (!spectator) return <Watch auction={auction} bigScreen />;
    return (
      <FitToFrame>
        <Watch auction={auction} onAir />
      </FitToFrame>
    );
  }
  return (
    <main className="flex h-screen items-center justify-center bg-[#070B14] px-6 text-center text-xl text-[#8FA3C0]">
      {auction === null && "This stream link is no longer active. Ask the auctioneer for a new one."}
      {auction?.status === "cancelled" && "This auction was cancelled."}
    </main>
  );
}

const PAGE_WIDTH = 1280;

/** A video cannot scroll: scales the page to fill the frame's width, or smaller when it would not fit the height. */
function FitToFrame({ children }: { children: React.ReactNode }) {
  const page = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = page.current;
    if (!el) return;
    const fit = () => setScale(Math.min(window.innerWidth / PAGE_WIDTH, window.innerHeight / el.offsetHeight));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    window.addEventListener("resize", fit);
    return () => {
      watch.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, []);
  return (
    <div className="app-shell flex h-screen items-center justify-center overflow-hidden bg-canvas text-fg">
      <div ref={page} className="flex-shrink-0" style={{ width: PAGE_WIDTH, transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}
