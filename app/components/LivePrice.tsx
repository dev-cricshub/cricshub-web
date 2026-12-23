"use client";

import { usePrices } from "@/lib/prices";

/**
 * A price from the admin panel, e.g. <LivePrice id="sub-monthly" fallback={149} />.
 * `from` shows the cheapest overlay bundle. Shows the fallback until prices load.
 */
export function LivePrice({ id, from, fallback }: { id?: string; from?: "bundle"; fallback: number }) {
  const prices = usePrices();
  let value = fallback;
  if (prices) {
    if (from === "bundle") {
      const all = Object.entries(prices).filter(([k]) => k.startsWith("bundle-")).map(([, p]) => p.price);
      if (all.length) value = Math.min(...all);
    } else if (id && prices[id]) {
      value = prices[id].price;
    }
  }
  return <>₹{value.toLocaleString("en-IN")}</>;
}
