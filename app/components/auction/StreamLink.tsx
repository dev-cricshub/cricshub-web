"use client";

import { useEffect, useRef, useState } from "react";
import { ghostBtn, primaryBtn, secondaryBtn } from "@/app/components/layout/appStyles";
import { Modal, Switch, cn, useToast } from "@/app/components/ui";
import { auctionService, DEFAULT_OVERLAY, type OverlayState } from "@/lib/auction/store";
import type { AuctionTeam } from "@/lib/auction/types";

/**
 * The OBS/vMix links: set up once before the show. Opening the dialog creates the link. What is on air during the
 * auction is changed from the live console's side panel ({@link OnAirPanel}), so it never covers the bid buttons.
 */
export function StreamLinkDialog({
  auctionId,
  teams = [],
  controls = true,
  onClose,
}: {
  auctionId: string;
  teams?: AuctionTeam[];
  /** Also show the on-air controls. Off in the live console, which has them in its side panel. */
  controls?: boolean;
  onClose: () => void;
}) {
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
      icon: "ri-camera-lens-line",
      label: "Camera overlay",
      tag: "Transparent",
      hint: "Graphics over your hall camera. Player card, bids and SOLD change by themselves.",
      url: overlayUrl,
    },
    { icon: "ri-tv-2-line", label: "Big screen", tag: "Full screen", hint: "TV look with large text. Best for most streams.", url },
    {
      icon: "ri-layout-grid-line",
      label: "Spectator page",
      tag: "Full screen",
      hint: "Bids, every team's purse and latest sales on one page.",
      url: `${url}?design=spectator`,
    },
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
    <Modal open onClose={onClose} title="Stream links" description="Paste one into OBS or vMix as a Browser source, 1920 × 1080. No sign-in needed." size="lg">
      {token === undefined ? (
        <p className="text-sm text-fg-muted">Getting your links…</p>
      ) : token === null ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-fg-muted">{error ?? "Stream links are off. Nobody can open the old ones."}</p>
          <button type="button" className={primaryBtn} disabled={busy} onClick={() => void change(() => auctionService.streamLink(auctionId), "Stream links are on.")}>
            {error ? "Try again" : "Create links"}
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-2.5">
            {designs.map((d) => {
              const done = copied === d.url;
              return (
                <li key={d.label} className="flex items-center gap-3 rounded-xl border border-line bg-surface-2/50 p-3">
                  <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg bg-primary-soft text-xl text-primary-soft-fg" aria-hidden>
                    <i className={d.icon} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-fg">
                      {d.label}
                      <span className="whitespace-nowrap rounded-md bg-surface-3 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-fg-subtle">{d.tag}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-fg-muted">{d.hint}</p>
                    <p className="mt-1 truncate font-mono text-[11px] text-fg-subtle" title={d.url}>
                      {d.url.replace(/^https?:\/\//, "")}
                    </p>
                  </div>
                  <div className="flex flex-shrink-0 flex-col gap-1.5 sm:flex-row">
                    <a href={d.url} target="_blank" rel="noreferrer" className={secondaryBtn} aria-label={`Preview ${d.label}`}>
                      <i className="ri-external-link-line text-sm" aria-hidden />
                      <span className="hidden sm:inline">Preview</span>
                    </a>
                    <button
                      type="button"
                      className={cn(primaryBtn, done && "bg-success hover:bg-success")}
                      aria-label={`Copy ${d.label} link`}
                      onClick={() => void copy(d.url)}
                    >
                      <i className={cn(done ? "ri-check-line" : "ri-file-copy-line", "text-sm")} aria-hidden />
                      {done ? "Copied" : "Copy"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          {controls ? (
            <OnAirPanel auctionId={auctionId} teams={teams} />
          ) : (
            <p className="flex items-start gap-2 rounded-lg bg-surface-2/60 px-3 py-2 text-xs text-fg-muted">
              <i className="ri-information-line mt-px text-sm text-primary-soft-fg" aria-hidden />
              <span>
                Change what is on air from the <b className="font-semibold text-fg">On air</b> panel beside the bid buttons. You can keep bidding while you do.
              </span>
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
            <button
              type="button"
              className={secondaryBtn}
              disabled={busy}
              onClick={() => void change(() => auctionService.streamLink(auctionId, true), "New links ready. The old ones no longer work.")}
            >
              Replace links
            </button>
            <button type="button" className={ghostBtn} disabled={busy} onClick={() => void change(() => auctionService.cancelStreamLink(auctionId), "Stream links turned off.")}>
              Turn off
            </button>
            <p className="text-xs text-fg-subtle">Both stop the current links right away.</p>
          </div>
        </div>
      )}
    </Modal>
  );
}

/**
 * What the camera overlay shows besides the automatic player card. Lives beside the bid buttons in the live console,
 * so the auctioneer can change the stream without stopping the bidding.
 */
export function OnAirPanel({
  auctionId,
  teams,
  onLinks,
  className,
}: {
  auctionId: string;
  teams: AuctionTeam[];
  /** Shows a Links button in the header. */
  onLinks?: () => void;
  className?: string;
}) {
  const toast = useToast();
  const [state, setState] = useState<OverlayState | null>(null);
  // Never locks the panel (that made it flicker on every tap); only the newest request's answer is kept.
  const latest = useRef(0);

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
    const id = ++latest.current;
    setState(next);
    const r = await auctionService.setOverlay(auctionId, next);
    if (id !== latest.current) return;
    if (!r.ok) {
      setState(prev);
      toast(r.error, { tone: "error" });
    } else setState(r.value);
  };

  const panels: { key: OverlayState["widget"]; label: string; icon: string }[] = [
    { key: "none", label: "Off", icon: "ri-close-circle-line" },
    { key: "purses", label: "Purses", icon: "ri-wallet-3-line" },
    { key: "squad", label: "Squad", icon: "ri-team-line" },
  ];
  const squadTeam = state?.widget === "squad" ? teams.find((t) => t.id === state.squadTeamId) : undefined;

  return (
    <section aria-label="On air" className={cn("overflow-hidden rounded-card border border-line bg-surface", className)}>
      <header className="flex items-center gap-2 border-b border-line bg-surface-2/50 px-4 py-2.5">
        <span className="relative flex h-2.5 w-2.5" aria-hidden>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger opacity-60" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-danger" />
        </span>
        <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-fg">On air</h2>
        <span className="text-[11px] text-fg-subtle">OBS / vMix</span>
        {onLinks && (
          <button
            type="button"
            onClick={onLinks}
            className="ml-auto inline-flex h-7 items-center gap-1 rounded-md border border-line px-2 text-xs font-medium text-fg-muted hover:border-line-strong hover:text-fg"
          >
            <i className="ri-link" aria-hidden /> Links
          </button>
        )}
      </header>

      {!state ? (
        <p className="px-4 py-4 text-sm text-fg-muted">Loading…</p>
      ) : (
        <div className="flex flex-col gap-3.5 px-4 py-3.5">
          <Switch
            checked={state.lowerThird}
            onChange={(on) => void apply({ ...state, lowerThird: on })}
            label={<span className="text-sm font-medium text-fg">Player card</span>}
            description={<span className="text-xs text-fg-subtle">Current player and live bid at the bottom</span>}
          />

          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-medium text-fg-muted">Side panel</p>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-canvas p-1" role="radiogroup" aria-label="Side panel">
              {panels.map((p) => {
                const on = state.widget === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={p.key === "squad" && teams.length === 0}
                    onClick={() =>
                      void apply(
                        p.key === "squad"
                          ? { ...state, widget: "squad", squadTeamId: state.squadTeamId ?? teams[0]?.id ?? null }
                          : { ...state, widget: p.key, squadTeamId: null },
                      )
                    }
                    className={cn(
                      "inline-flex h-8 items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors disabled:opacity-50",
                      on ? "bg-primary text-primary-fg shadow-sm" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
                    )}
                  >
                    <i className={p.icon} aria-hidden />
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {state.widget === "squad" && teams.length > 0 && (
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Squad of">
              {teams.map((t) => {
                const on = squadTeam?.id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => void apply({ ...state, widget: "squad", squadTeamId: t.id })}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors disabled:opacity-60",
                      on ? "border-transparent text-white" : "border-line bg-surface-2 text-fg-muted hover:text-fg",
                    )}
                    style={on ? { background: t.color } : undefined}
                  >
                    {!on && <span className="h-2 w-2 rounded-full" style={{ background: t.color }} aria-hidden />}
                    {t.shortName}
                  </button>
                );
              })}
            </div>
          )}

          <p className="text-[11px] text-fg-subtle">
            Now showing:{" "}
            <b className="font-semibold text-fg-muted">
              {[state.lowerThird && "player card", state.widget === "purses" && "team purses", squadTeam && `${squadTeam.shortName} squad`]
                .filter(Boolean)
                .join(" + ") || "camera only"}
            </b>
            . Updates in about 2 seconds.
          </p>
        </div>
      )}
    </section>
  );
}
