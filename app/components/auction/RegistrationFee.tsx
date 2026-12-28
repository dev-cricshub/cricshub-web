"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Alert, Badge, Button, Field, Input, useToast } from "@/app/components/ui";
import { buttonClasses } from "@/app/components/ui/Button";
import { inr } from "@/lib/auction/format";
import { auctionService } from "@/lib/auction/store";
import { uploadFile } from "@/lib/api";
import type { MyRegistration } from "@/lib/auction/types";

/** The player's registration fee: pay the organiser by UPI, then send the UTR. Renders nothing when there's nothing to pay. */
export default function RegistrationFee({ registration, onPaid }: { registration: MyRegistration; onPaid: () => void }) {
  const toast = useToast();
  const payment = registration.payment;
  const link = payment?.payable ? payment.upiLink : undefined;
  const [qr, setQr] = useState<string | null>(null);
  const [utr, setUtr] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [shot, setShot] = useState<string | null>(null);
  const [shotError, setShotError] = useState<string | undefined>();
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setQr(null);
    if (link) void QRCode.toDataURL(link, { width: 400, margin: 1 }).then(setQr, () => {});
  }, [link]);

  if (!payment?.payable || !payment.upiId) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payment.upiId!);
      toast("UPI ID copied.", { tone: "success" });
    } catch {
      toast(payment.upiId!, { tone: "info" });
    }
  };

  const wantShot = !!payment.screenshotWanted;

  const pickShot = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setShotError("Choose an image of the payment screen.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setShotError("Choose an image under 5 MB.");
      return;
    }
    setShotError(undefined);
    setUploading(true);
    try {
      setShot(await uploadFile(file));
    } catch {
      setShotError("Upload failed. Try again.");
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    const value = utr.replace(/\s+/g, "");
    const badUtr = !/^[A-Za-z0-9]{6,35}$/.test(value);
    const noShot = wantShot && !shot;
    setError(badUtr ? "Enter the UTR / transaction ID from your UPI app (letters and digits only)." : undefined);
    setShotError(noShot ? "Upload a screenshot of the payment." : undefined);
    if (badUtr || noShot) return;
    setBusy(true);
    const result = await auctionService.submitRegistrationPayment(registration.id, value, wantShot ? shot ?? undefined : undefined);
    setBusy(false);
    if (!result.ok) {
      if (result.fields?.some((f) => f.path === "screenshotUrl")) {
        setShot(null);
        setShotError(result.error);
      } else setError(result.error);
      if (!result.fields?.length) onPaid(); // the place or the fee changed: show the current state
      return;
    }
    toast("Payment details sent to the organiser.", { tone: "success" });
    onPaid();
  };

  return (
    <div className="space-y-4">
      {payment.status === "rejected" && (
        <Alert tone="danger" title="The organiser couldn't find your payment">
          {payment.reason ? `${payment.reason.replace(/[.\s]+$/, "")}. ` : ""}Check the UTR in your UPI app and send it again. Don&apos;t pay twice if the money left your account.
        </Alert>
      )}
      <div className="rounded-xl border border-line bg-surface-2 px-4 py-3">
        <p className="text-xs font-medium text-fg-muted">Registration fee</p>
        <p className="mt-1 font-display text-4xl font-bold leading-none tabular-nums text-fg">{inr(payment.amount)}</p>
        {payment.payeeName && <p className="mt-1 text-xs text-fg-subtle">Paid directly to the organiser, {payment.payeeName}.</p>}
      </div>
      <div className="flex flex-col items-center gap-2.5">
        {/* White tile in both themes so every scanner can read it */}
        <div className="rounded-card border border-line bg-white p-3 shadow-card">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt={`UPI QR code to pay ${inr(payment.amount)}`} width={200} height={200} className="block h-[200px] w-[200px] rounded-lg" />
          ) : (
            <div className="h-[200px] w-[200px] animate-pulse rounded-lg bg-black/5" aria-hidden />
          )}
        </div>
        <p className="text-center text-xs text-fg-subtle">Scan with PhonePe, GPay, Paytm, or BHIM</p>
      </div>
      <a href={payment.upiLink} className={buttonClasses({ variant: "outline", size: "md", block: true, className: "sm:hidden" })}>
        <i className="ri-smartphone-line text-[1.1em]" aria-hidden />
        Open in a UPI app
      </a>
      <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-2xs font-medium uppercase tracking-wider text-fg-subtle">UPI ID</p>
          <p className="break-all font-mono text-sm font-medium text-fg">{payment.upiId}</p>
        </div>
        <Button size="sm" variant="outline" icon="ri-file-copy-line" onClick={() => void copy()}>
          Copy
        </Button>
      </div>
      <Field label="UTR / transaction ID" required error={error} hint="In your UPI app, open the payment to find it. Usually 12 digits.">
        {({ id, invalid }) => (
          <Input id={id} invalid={invalid} autoComplete="off" maxLength={50} placeholder="e.g. 425123456789" value={utr} onChange={(e) => setUtr(e.target.value)} />
        )}
      </Field>
      {wantShot && (
        <Field label="Payment screenshot" required error={shotError} hint="The screen in your UPI app that shows the payment went through. Only the organiser sees it.">
          {({ id }) => (
            <div className="flex flex-wrap items-center gap-3">
              <input id={id} type="file" accept="image/*" disabled={uploading || busy} onChange={(e) => void pickShot(e.target.files?.[0])} className="text-sm" />
              {uploading ? <span className="text-sm text-fg-muted">Uploading…</span> : shot ? <Badge tone="success">Uploaded</Badge> : null}
            </div>
          )}
        </Field>
      )}
      <Button block disabled={busy || uploading} onClick={() => void submit()}>
        I&apos;ve paid, send to organiser
      </Button>
    </div>
  );
}
