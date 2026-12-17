"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import UpiCheckoutModal from "@/app/components/UpiCheckoutModal";
import { useToast } from "@/app/components/ui";
import { auctionService } from "@/lib/auction/store";
import { getStoredUser } from "@/lib/session";

/**
 * "New auction" for organisers: each auction is paid for by UPI. Creates it straight away when a payment is ready,
 * otherwise opens the checkout (or resumes one waiting for approval) and creates it once that is confirmed.
 * Render `checkout` on the page; `priceNote` goes next to the button.
 */
export function useCreateAuction() {
  const router = useRouter();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [paying, setPaying] = useState(false);
  const [price, setPrice] = useState<{ price: number; paidUnused: number } | null>(null);

  useEffect(() => {
    void auctionService.price().then((r) => r.ok && setPrice(r.value));
  }, []);

  const create = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    const result = await auctionService.createDraft();
    setCreating(false);
    if (result.ok) router.push(`/auctions/${result.value.id}?setup=fee`);
    else if (result.code === "PAYMENT_REQUIRED") setPaying(true);
    else toast(result.error, { tone: "error" });
  }, [creating, router, toast]);

  const onConfirmed = useCallback(() => {
    setPaying(false);
    void create();
  }, [create]);

  const userId = paying ? getStoredUser()?.id : undefined;
  const checkout = userId ? <UpiCheckoutModal auction userId={userId} onClose={() => setPaying(false)} onConfirmed={onConfirmed} /> : null;

  const priceNote =
    !price || price.price <= 0
      ? null
      : price.paidUnused > 0
        ? `${price.paidUnused} paid auction${price.paidUnused === 1 ? "" : "s"} ready to create`
        : `₹${price.price.toLocaleString("en-IN")} per auction`;

  return { create, creating, checkout, priceNote };
}
