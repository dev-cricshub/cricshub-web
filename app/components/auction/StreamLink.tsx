"use client";

import { useEffect, useState } from "react";
import { ghostBtn, primaryBtn, secondaryBtn } from "@/app/components/layout/appStyles";
import { Input, Modal, cn, useToast } from "@/app/components/ui";
import { auctionService, DEFAULT_OVERLAY, type OverlayState } from "@/lib/auction/store";
import type { AuctionTeam } from "@/lib/auction/types";

/** The auctioneer's OBS/vMix link: copy it, replace it or turn it off. Opening the dialog creates the link. */
export function StreamLinkDialog({ auctionId, teams = [], onClose }: { auctionId: string; teams?: AuctionTeam[]; onClose: () => void }) {
  const toast = useToast();
  // undefined: loading; null: no link (turned off, or it could not be loaded)
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const url = token ? `${window.location.origin}/auction-stream/${token}` : "";
  const overlayUrl = token ? `${window.location.origin}/auction-overlay/${token}` : "";
  const designs = [
    {
      label: "Overlay on your camera",
      hint: "Transparent graphics over the hall camera: player card, live bids, SOLD / UNSOLD and next player change by themselves.",
      url: overlayUrl,
    },
    { label: "Big screen", hint: "Full-screen TV look with large text. Best for most streams.", url },
    { label: "Spectator page", hint: "Bids, every team's purse and latest sales on one page.", url: `${url}?design=spectator` },
  ];

  useEffect(() => {
    let closed = false;
    void auctionService.streamLink(auctionId).then((r) => {
      if (closed) return;
      setToken(r.ok ? r.value.token : null);
      setError(r.ok ? null : r.error);
    });
    return () => {
      closed = true;
    };
  }, [auctionId]);

  const change = async (action: () => ReturnType<typeof auctionService.streamLink>, done: string) => {
    setBusy(true);
    const r = await action();
    setBusy(false);
    if (!r.ok) {
      toast(r.error, { tone: "error" });
      return;
    }
    setError(null);
    setCopied(null);
    setToken(r.value.token);
    toast(done, { tone: "success" });
  };

  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(link);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      toast("Could not copy. Select the link and copy it.", { tone: "info" });
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Stream links for OBS or vMix"
      description="Shows the live auction without signing in. Anyone with a link can watch, even if the auction is private."
      size="lg"
    >
      {token === undefined ? (
        <p className="text-sm text-fg-muted">Getting your link…</p>
      ) : token === null ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-fg-muted">{error ?? "The stream link is off. Nobody can open the old one."}</p>
          <button type="button" className={primaryBtn} disabled={busy} onClick={() => void change(() => auctionService.streamLink(auctionId), "Stream link is on.")}>
            {error ? "Try again" : "Create a link"}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {designs.map((d) => (
            <div key={d.label} className="flex flex-col gap-1.5">
              <p className="text-sm font-medium text-fg">{d.label}</p>
              <div className="flex items-center gap-2">
                <Input readOnly value={d.url} aria-label={`${d.label} stream link`} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1" />
                <button type="button" className={primaryBtn} aria-label={`Copy ${d.label} stream link`} onClick={() => void copy(d.url)}>
                  <i className={cn(copied === d.url ? "ri-check-line" : "ri-file-copy-line", "text-sm")} aria-hidden />
                  {copied === d.url ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="text-xs text-fg-subtle">{d.hint}</p>
            </div>
          ))}
          <OverlayControls auctionId={auctionId} teams={teams} />
          <dl className="flex flex-col gap-2 text-sm text-fg-muted">
            <div>
              <dt className="inline font-medium text-fg">OBS: </dt>
              <dd className="inline">Sources, Add, Browser. Paste a link, set width 1920 and height 1080.</dd>
            </div>
            <div>
              <dt className="inline font-medium text-fg">vMix: </dt>
              <dd className="inline">Add Input, Web Browser. Paste a link, set width 1920 and height 1080.</dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <button
              type="button"
              className={secondaryBtn}
              disabled={busy}
              onClick={() => void change(() => auctionService.streamLink(auctionId, true), "New links ready. The old ones no longer work.")}
            >
              Replace links
            </button>
            <button
              type="button"
              className={ghostBtn}
              disabled={busy}
              onClick={() => void change(() => auctionService.cancelStreamLink(auctionId), "Stream link turned off.")}
            >
              Turn off
            </button>
            <p className="text-xs text-fg-subtle">Both stop the current links right away.</p>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** What the camera overlay shows besides the automatic player card: like tapping a scoring overlay on air. */
function OverlayControls({ auctionId, teams }: { auctionId: string; teams: AuctionTeam[] }) {
  const toast = useToast();
  const [state, setState] = useState<OverlayState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let closed = false;
    void auctionService.overlay(auctionId).then((r) => {
      if (!closed) setState(r.ok ? r.value : DEFAULT_OVERLAY);
    });
    return () => {
      closed = true;
    };
  }, [auctionId]);

  const apply = async (next: OverlayState) => {
    const prev = state;
    setState(next);
    setBusy(true);
    const r = await auctionService.setOverlay(auctionId, next);
    setBusy(false);
    if (!r.ok) {
      setState(prev);
      toast(r.error, { tone: "error" });
    } else setState(r.value);
  };

  if (!state) return <p className="text-sm text-fg-muted">Loading overlay controls…</p>;

  const chip = (on: boolean) =>
    cn(
      "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-semibold transition-colors disabled:opacity-60",
      on ? "border-primary bg-primary-soft text-fg ring-1 ring-primary" : "border-line bg-surface-2 text-fg-muted hover:border-line-strong hover:text-fg",
    );

  return (
    <section aria-label="Overlay on air" className="flex flex-col gap-3 rounded-xl border border-line bg-surface-2/40 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-fg">On air in the overlay</p>
          <p className="text-xs text-fg-subtle">Changes show in OBS / vMix within 2 seconds.</p>
        </div>
        <button
          type="button"
          disabled={busy}
          aria-pressed={state.lowerThird}
          className={chip(state.lowerThird)}
          onClick={() => void apply({ ...state, lowerThird: !state.lowerThird })}
        >
          <i className={state.lowerThird ? "ri-eye-line" : "ri-eye-off-line"} aria-hidden />
          Player card {state.lowerThird ? "on" : "off"}
        </button>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Side panel">
        <button type="button" disabled={busy} aria-pressed={state.widget === "none"} className={chip(state.widget === "none")} onClick={() => void apply({ ...state, widget: "none", squadTeamId: null })}>
          No side panel
        </button>
        <button type="button" disabled={busy} aria-pressed={state.widget === "purses"} className={chip(state.widget === "purses")} onClick={() => void apply({ ...state, widget: "purses", squadTeamId: null })}>
          <i className="ri-wallet-3-line" aria-hidden />
          Team purses
        </button>
      </div>
      {teams.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-fg-muted">Squad card</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Squad card">
            {teams.map((t) => {
              const on = state.widget === "squad" && state.squadTeamId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={busy}
                  aria-pressed={on}
                  className={chip(on)}
                  onClick={() => void apply({ ...state, widget: on ? "none" : "squad", squadTeamId: on ? null : t.id })}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: t.color }} aria-hidden />
                  {t.shortName}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
