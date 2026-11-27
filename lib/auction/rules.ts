"use client";

import { useEffect, useState } from "react";
import { inr } from "./format";
import type { Auction, AuctionRules } from "./types";

/*
 * Rules presets, a plain-language description of how bids climb, and "the organiser has looked at the rules".
 * The server has no field for that last one yet, so it is kept per auction in this browser. It is a nudge, not a
 * gate the server enforces: once an auction is scheduled its rules count as confirmed everywhere.
 */

export interface RulesPreset {
  key: "gully" | "club" | "corporate";
  label: string;
  summary: string;
  rules: Pick<AuctionRules, "pursePerTeam" | "increments" | "minSquad" | "maxSquad">;
}

export const RULES_PRESETS: RulesPreset[] = [
  {
    key: "gully",
    label: "Gully league",
    summary: "₹1L purse · 8–11 players · small steps",
    rules: { pursePerTeam: 100_000, minSquad: 8, maxSquad: 11, increments: [{ upTo: 10_000, step: 1_000 }, { upTo: null, step: 5_000 }] },
  },
  {
    key: "club",
    label: "Club league",
    summary: "₹10L purse · 11–15 players",
    rules: { pursePerTeam: 1_000_000, minSquad: 11, maxSquad: 15, increments: [{ upTo: 200_000, step: 10_000 }, { upTo: null, step: 25_000 }] },
  },
  {
    key: "corporate",
    label: "Corporate",
    summary: "₹25L purse · 11–14 players",
    rules: { pursePerTeam: 2_500_000, minSquad: 11, maxSquad: 14, increments: [{ upTo: 500_000, step: 25_000 }, { upTo: null, step: 50_000 }] },
  },
];

/** "Bids rise by ₹10,000 until ₹1,00,000, then by ₹25,000." */
export function describeIncrements(rules: AuctionRules): string {
  const slabs = [...rules.increments].sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity));
  if (!slabs.length) return "No bid steps set.";
  const parts = slabs.map((s, i) => {
    const by = `${i === 0 ? "by " : "then by "}${inr(s.step)}`;
    return s.upTo == null ? by : `${by} until ${inr(s.upTo)}`;
  });
  return `Bids rise ${parts.join(", ")}.`;
}

/** The amounts a player starting at `base` would be bid through, for a quick picture of the steps. */
export function bidLadder(rules: AuctionRules, base: number, count = 10): number[] {
  const slabs = [...rules.increments].sort((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity));
  const stepAt = (amount: number) => (slabs.find((s) => s.upTo == null || amount < s.upTo) ?? slabs[slabs.length - 1])?.step ?? 0;
  const out: number[] = [];
  let amount = base;
  for (let i = 0; i < count && amount > 0; i++) {
    out.push(amount);
    const step = stepAt(amount);
    if (step <= 0) break;
    amount += step;
  }
  return out;
}

const KEY = (id: string) => `cricshub.auction.rulesConfirmed.${id}`;
const EVENT = "cricshub:rules-confirmed";

export function confirmRules(auctionId: string) {
  try {
    localStorage.setItem(KEY(auctionId), "1");
  } catch {
    /* storage unavailable: the nudge just shows again */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: auctionId }));
}

/** True once the organiser has confirmed (or saved) the rules, or the auction is past the draft stage. */
export function useRulesConfirmed(auction: Auction): boolean {
  const [stored, setStored] = useState(false);
  useEffect(() => {
    const read = () => {
      try {
        setStored(localStorage.getItem(KEY(auction.id)) === "1");
      } catch {
        setStored(false);
      }
    };
    read();
    window.addEventListener(EVENT, read);
    return () => window.removeEventListener(EVENT, read);
  }, [auction.id]);
  return auction.status !== "draft" || stored;
}
