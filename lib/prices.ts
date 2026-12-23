"use client";

// Prices are set in the admin panel and served by GET /api/v1/config/prices.
// Pages keep their built-in prices as a fallback and swap in the live ones once loaded.

import { useEffect, useState } from "react";
import { API_BASE } from "@/lib/site";

export type LivePrices = Record<string, { price: number; originalPrice: number }>;

let cache: { at: number; data: LivePrices } | null = null;
let inflight: Promise<LivePrices | null> | null = null;

export function fetchPrices(): Promise<LivePrices | null> {
  if (cache && Date.now() - cache.at < 60_000) return Promise.resolve(cache.data);
  inflight ??= fetch(`${API_BASE}/api/v1/config/prices`)
    .then((r) => (r.ok ? r.json() : null))
    .then((d: LivePrices | null) => {
      if (d) cache = { at: Date.now(), data: d };
      return d;
    })
    .catch(() => null)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export function usePrices(): LivePrices | null {
  const [prices, setPrices] = useState<LivePrices | null>(cache?.data ?? null);
  useEffect(() => {
    let alive = true;
    fetchPrices().then((p) => alive && p && setPrices(p));
    return () => {
      alive = false;
    };
  }, []);
  return prices;
}

/** Returns the items with live prices applied. An originalPrice of 0 hides the struck-through price. */
export function withLivePrices<T extends { id: string; price: number; originalPrice?: number }>(items: T[], prices: LivePrices | null): T[] {
  if (!prices) return items;
  return items.map((it) => {
    const p = prices[it.id];
    if (!p) return it;
    return { ...it, price: p.price, originalPrice: p.originalPrice > p.price ? p.originalPrice : undefined };
  });
}
