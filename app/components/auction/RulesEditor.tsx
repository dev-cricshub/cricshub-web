"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Switch, cn, useToast } from "@/app/components/ui";
import { defaultRules } from "@/lib/auction/engine";
import { inr } from "@/lib/auction/format";
import { auctionService } from "@/lib/auction/store";
import type { Auction, AuctionRules, PlayerRole } from "@/lib/auction/types";
import { PLAYER_ROLES, ROLE_LABEL } from "@/lib/auction/types";

/** Colours for the price bands, lightest first, so the bar reads low → high. */
const BAND_COLORS = ["bg-brand-200", "bg-brand-400", "bg-brand-600", "bg-brand-800", "bg-brand-950"];
const ROLE_SHORT: Record<PlayerRole, string> = { BAT: "BAT", BOWL: "BWL", AR: "AR", WK: "WK" };
const MAX_SQUAD_CAP = 30;

type Issue = { text: string; blocking: boolean };

/** Rules section of the auction admin: edit in place while setup is open, read-only once the auction starts. */
export function RulesPage({
  auction,
  nav,
  onBack,
  onContinue,
}: {
  auction: Auction;
  nav: React.ReactNode;
  onBack: () => void;
  onContinue: () => void;
}) {
  const toast = useToast();
  const editable = auction.status === "draft" || auction.status === "scheduled";
  const [rules, setRules] = useState<AuctionRules>(() => normalise(auction.rules));
  const [saved, setSaved] = useState<AuctionRules>(() => normalise(auction.rules));
  const [justSaved, setJustSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [serverErrors, setServerErrors] = useState<string[]>([]);

  // Another device changed the rules: take them unless we're mid-edit.
  const serverRules = JSON.stringify(normalise(auction.rules));
  useEffect(() => {
    const next = JSON.parse(serverRules) as AuctionRules;
    setSaved(next);
    setRules((cur) => (JSON.stringify(cur) === JSON.stringify(saved) ? next : cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverRules]);

  const dirty = JSON.stringify(rules) !== JSON.stringify(saved);
  const set = (patch: Partial<AuctionRules>) => {
    setRules((r) => ({ ...r, ...patch }));
    setJustSaved(false);
    setServerErrors([]);
  };

  const base = lowestBasePrice(auction);
  const issues = checkRules(rules, base);
  const blocking = issues.filter((i) => i.blocking);
  const roleMinSum = rules.roleLimits.reduce((sum, l) => sum + l.min, 0);

  const save = async () => {
    if (!dirty) {
      onContinue();
      return;
    }
    setBusy(true);
    const result = await auctionService.saveRules(auction.id, rules);
    setBusy(false);
    if (!result.ok) {
      setServerErrors(result.fields?.map((f) => f.message) ?? []);
      toast(result.error, { tone: "error" });
      return;
    }
    const next = normalise(result.value.rules);
    setSaved(next);
    setRules(next);
    setJustSaved(true);
    toast("Rules saved.", { tone: "success" });
    onContinue();
  };

  const saveState = justSaved && !dirty
    ? { text: "All changes saved", tone: "bg-success text-success" }
    : dirty
      ? { text: "Unsaved changes", tone: "bg-warning text-warning" }
      : JSON.stringify(rules) === JSON.stringify(normalise(defaultRules()))
        ? { text: "Default rules, not changed", tone: "bg-fg-subtle text-fg-subtle" }
        : { text: "No unsaved changes", tone: "bg-fg-subtle text-fg-subtle" };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <button type="button" onClick={onBack} className="self-start text-sm text-fg-subtle hover:text-fg">
            ← {auction.name}
          </button>
          <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-[26px]">Rules</h1>
          <p className="text-sm text-fg-muted">
            {editable ? "Sensible defaults are already filled in. Change only what your league needs." : "Rules are locked once the auction starts."}
          </p>
        </div>
        {editable && (
          <Button variant="ghost" className="border border-line" onClick={() => set(normalise(defaultRules()))}>
            Reset to defaults
          </Button>
        )}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[210px_minmax(0,1fr)]">
        {nav}
        <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
          <fieldset disabled={!editable} className="flex min-w-0 flex-col gap-4">
            {!editable && (
              <Alert tone="info" title="Rules are locked">
                Purse, increments and squad limits stay as they were when the auction started.
              </Alert>
            )}

            <RuleSection n={1} title="Budget" description="How much each team can spend.">
              <label className="flex max-w-[360px] flex-col gap-1.5">
                <span className="text-sm font-semibold">Purse per team</span>
                <MoneyInput value={rules.pursePerTeam} onChange={(pursePerTeam) => set({ pursePerTeam })} showShort className="h-[42px]" />
              </label>
              <div>
                <ToggleRow
                  title="Different purse for some teams"
                  description="Use this when one franchise brings a different budget. You set it per team on the Teams page."
                  checked={rules.allowPurseOverride}
                  onChange={(allowPurseOverride) => set({ allowPurseOverride })}
                />
                <ToggleRow
                  title="Keep money for the minimum squad"
                  description="A team can’t bid so high that it can’t afford base price for the players it still needs."
                  checked={rules.reserveForMinSquad !== false}
                  onChange={(reserveForMinSquad) => set({ reserveForMinSquad })}
                  note={reserveExample(rules, base)}
                />
              </div>
            </RuleSection>

            <RuleSection n={2} title="Squad size" description="Limits for every team’s final squad.">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-semibold">Minimum players</span>
                  <Stepper
                    label="minimum players"
                    value={String(rules.minSquad)}
                    onDec={() => set({ minSquad: Math.max(0, rules.minSquad - 1) })}
                    onInc={() => set({ minSquad: Math.min(rules.maxSquad, rules.minSquad + 1) })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-semibold">Maximum players</span>
                  <Stepper
                    label="maximum players"
                    value={String(rules.maxSquad)}
                    onDec={() => set({ maxSquad: Math.max(Math.max(1, rules.minSquad), rules.maxSquad - 1) })}
                    onInc={() => set({ maxSquad: Math.min(MAX_SQUAD_CAP, rules.maxSquad + 1) })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-semibold">Overseas players</span>
                  <Stepper
                    label="overseas limit"
                    value={rules.overseasLimit == null ? "No cap" : String(rules.overseasLimit)}
                    muted={rules.overseasLimit == null}
                    onDec={() => set({ overseasLimit: rules.overseasLimit == null ? null : rules.overseasLimit - 1 < 0 ? null : rules.overseasLimit - 1 })}
                    onInc={() => set({ overseasLimit: rules.overseasLimit == null ? 0 : Math.min(rules.maxSquad, rules.overseasLimit + 1) })}
                  />
                  <span className="text-xs text-fg-subtle">Go below 0 for no cap</span>
                </div>
              </div>
            </RuleSection>

            <RuleSection n={3} title="Bid increments" description="How much each new bid goes up, depending on the current bid.">
              <IncrementBands rules={rules} onChange={(increments) => set({ increments })} editable={editable} />
            </RuleSection>

            <RuleSection n={4} title="Role limits" description="Minimum and maximum players of each role in a squad.">
              <RoleLimits rules={rules} onChange={(roleLimits) => set({ roleLimits })} />
              <p className={cn("text-sm", roleMinSum <= rules.minSquad ? "text-success" : "text-warning")}>
                {roleMinSum <= rules.minSquad
                  ? `✓ Role minimums add up to ${roleMinSum} of ${rules.minSquad} players. Teams can fill the rest freely.`
                  : `⚠ Role minimums add up to ${roleMinSum}, more than the minimum squad of ${rules.minSquad}.`}
              </p>
            </RuleSection>
          </fieldset>

          <aside className="flex flex-col gap-3.5 xl:sticky xl:top-[calc(var(--header-h)+24px)]">
            <div className="flex flex-col gap-3 rounded-2xl border border-primary/40 bg-gradient-to-br from-primary-soft to-surface to-80% p-5">
              <h3 className="text-[15px] font-semibold">Rules at a glance</h3>
              {[
                { k: "Purse", v: rules.pursePerTeam ? `${inr(rules.pursePerTeam)}${rules.allowPurseOverride ? " (can vary)" : ""}` : "—" },
                { k: "Squad", v: `${rules.minSquad}–${rules.maxSquad} players` },
                { k: "Overseas", v: rules.overseasLimit == null ? "No cap" : rules.overseasLimit === 0 ? "None allowed" : `Up to ${rules.overseasLimit}` },
                { k: "Price bands", v: `${rules.increments.length} ${rules.increments.length === 1 ? "band" : "bands"}` },
                { k: "First raise", v: `+${inr(rules.increments[0]?.step ?? 0)}` },
                { k: "Money kept back", v: rules.reserveForMinSquad === false ? "No" : "Yes" },
              ].map((row) => (
                <div key={row.k} className="flex justify-between gap-3 text-sm">
                  <span className="text-fg-muted">{row.k}</span>
                  <span className="text-right font-semibold tabular-nums">{row.v}</span>
                </div>
              ))}
            </div>
            <div
              role="status"
              className={cn("flex flex-col gap-2 rounded-2xl border bg-surface px-5 py-4", issues.length || serverErrors.length ? "border-warning/50" : "border-line")}
            >
              <span className={cn("text-sm font-semibold", issues.length || serverErrors.length ? "text-warning" : "text-success")}>
                {issues.length + serverErrors.length === 0
                  ? "✓ Rules look good"
                  : `${issues.length + serverErrors.length} ${issues.length + serverErrors.length === 1 ? "thing" : "things"} to fix`}
              </span>
              {issues.length + serverErrors.length === 0 ? (
                <span className="text-sm leading-relaxed text-fg-muted">Nothing conflicts.{editable ? " You can save and add teams." : ""}</span>
              ) : (
                [...issues.map((i) => i.text), ...serverErrors].map((t) => (
                  <span key={t} className="text-sm leading-relaxed text-fg-muted">
                    • {t}
                  </span>
                ))
              )}
            </div>
          </aside>
        </div>
      </div>

      {editable && (
        <div className="sticky bottom-[var(--tabbar-h,0px)] z-20 -mx-4 -mb-6 border-t border-line bg-canvas/95 backdrop-blur-xl sm:-mb-8 md:mx-0 md:rounded-t-2xl md:border-x">
          <div className="flex items-center gap-3 px-4 py-3 md:px-5">
            <span className={cn("flex flex-1 items-center gap-2 text-sm", saveState.tone.split(" ")[1])}>
              <span className={cn("h-2 w-2 rounded-full", saveState.tone.split(" ")[0])} aria-hidden />
              {saveState.text}
            </span>
            <Button
              variant="ghost"
              className="border border-line"
              disabled={!dirty || busy}
              onClick={() => {
                setRules(saved);
                setServerErrors([]);
              }}
            >
              Discard
            </Button>
            <Button disabled={blocking.length > 0 || busy} onClick={() => void save()}>
              {busy ? "Saving…" : dirty ? "Save and continue to Teams" : "Continue to Teams"}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

function RuleSection({ n, title, description, children }: { n: number; title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface px-4 py-5 sm:px-5">
      <div className="flex items-start gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] bg-primary-soft text-[13px] font-bold text-primary-soft-fg">{n}</span>
        <span className="flex flex-col gap-0.5">
          <h2 className="text-base font-semibold">{title}</h2>
          <span className="text-sm text-fg-subtle">{description}</span>
        </span>
      </div>
      {children}
    </section>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
  note,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  note?: string;
}) {
  return (
    <div className="flex items-start gap-4 border-t border-line py-3.5">
      <span className="flex flex-1 flex-col gap-1">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-sm leading-relaxed text-fg-subtle">{description}</span>
        {note && <span className="mt-1.5 self-start rounded-lg bg-primary-soft px-2.5 py-1.5 text-xs text-primary-soft-fg">{note}</span>}
      </span>
      <Switch checked={checked} onChange={onChange} label={<span className="sr-only">{title}</span>} />
    </div>
  );
}

function Stepper({
  label,
  value,
  muted,
  size = "md",
  onDec,
  onInc,
}: {
  label: string;
  value: string;
  muted?: boolean;
  size?: "sm" | "md";
  onDec: () => void;
  onInc: () => void;
}) {
  const btn = cn(
    "h-full shrink-0 text-primary-soft-fg hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40",
    size === "md" ? "w-10 text-lg" : "w-[34px] text-base",
  );
  return (
    <div className={cn("flex items-center overflow-hidden border border-line bg-canvas", size === "md" ? "h-[42px] rounded-[10px]" : "h-9 rounded-[9px]")}>
      <button type="button" aria-label={`Decrease ${label}`} onClick={onDec} className={btn}>
        −
      </button>
      <span
        aria-live="polite"
        className={cn("flex-1 text-center font-semibold tabular-nums", size === "md" ? "text-base" : "text-sm", muted ? "text-fg-subtle" : "text-fg")}
      >
        {value}
      </span>
      <button type="button" aria-label={`Increase ${label}`} onClick={onInc} className={btn}>
        +
      </button>
    </div>
  );
}

function MoneyInput({
  value,
  onChange,
  label,
  showShort,
  className,
}: {
  value: number | null;
  onChange: (v: number) => void;
  label?: string;
  showShort?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex h-[34px] items-center rounded-[10px] border border-line bg-canvas px-3 focus-within:border-primary focus-within:shadow-focus",
        className,
      )}
    >
      <span className="mr-1.5 text-fg-subtle">₹</span>
      <input
        aria-label={label}
        inputMode="numeric"
        value={value ? value.toLocaleString("en-IN") : ""}
        onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 0)}
        className="min-w-0 flex-1 border-0 bg-transparent text-sm font-medium text-fg outline-none tabular-nums"
      />
      {showShort && value ? <span className="text-xs font-semibold text-primary-soft-fg">{shortAmount(value)}</span> : null}
    </span>
  );
}

function IncrementBands({ rules, onChange, editable }: { rules: AuctionRules; onChange: (v: AuctionRules["increments"]) => void; editable: boolean }) {
  const bands = rules.increments;
  const n = bands.length;
  const update = (i: number, patch: Partial<AuctionRules["increments"][number]>) => onChange(bands.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const remove = (i: number) => {
    if (n <= 1) return;
    const next = bands.filter((_, j) => j !== i);
    next[next.length - 1] = { ...next[next.length - 1], upTo: null };
    onChange(next);
  };
  const add = () => {
    const prevUp = n > 1 ? bands[n - 2].upTo ?? 0 : 0;
    const last = bands[n - 1];
    onChange([...bands.slice(0, -1), { ...last, upTo: (prevUp || 50_000) * 2 }, { upTo: null, step: last.step * 2 }]);
  };

  return (
    <>
      <div aria-hidden className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
        {bands.map((b, i) => {
          const from = i === 0 ? 0 : bands[i - 1].upTo ?? 0;
          const last = i === n - 1;
          const flex = last ? 1.2 : Math.max(0.6, Math.log10(((b.upTo ?? from * 2) - from) / 10_000 + 1) * 1.4);
          return <span key={i} className={BAND_COLORS[i % BAND_COLORS.length]} style={{ flex }} />;
        })}
      </div>
      <div className="flex flex-col gap-2">
        {bands.map((b, i) => {
          const from = i === 0 ? 0 : bands[i - 1].upTo ?? 0;
          const last = i === n - 1;
          return (
            <div
              key={i}
              className="grid grid-cols-[12px_minmax(0,1fr)_32px] items-center gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5 sm:grid-cols-[12px_minmax(0,1.3fr)_minmax(0,1fr)_32px]"
            >
              <span className={cn("h-2.5 w-2.5 rounded-[3px]", BAND_COLORS[i % BAND_COLORS.length])} aria-hidden />
              <span className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
                {i === 0 ? (last ? "Any bid" : "Up to") : last ? `From ${inr(from)}` : `${inr(from)} to`}
                {!last && <MoneyInput label={`Band ${i + 1} upper limit`} value={b.upTo} onChange={(upTo) => update(i, { upTo })} className="w-[130px] bg-surface" />}
                {last && n > 1 && <span className="font-semibold text-fg">and above</span>}
              </span>
              <span className="col-start-2 row-start-2 flex items-center gap-2 text-sm text-fg-muted sm:col-start-auto sm:row-start-auto">
                raise by
                <MoneyInput label={`Band ${i + 1} raise amount`} value={b.step} onChange={(step) => update(i, { step })} className="min-w-0 flex-1 bg-surface" />
              </span>
              <button
                type="button"
                aria-label={`Remove band ${i + 1}`}
                disabled={n <= 1}
                onClick={() => remove(i)}
                className="col-start-3 row-start-1 flex h-8 w-8 items-center justify-center rounded-lg border border-line text-fg-subtle hover:bg-surface-2 hover:text-fg disabled:opacity-35 sm:col-start-auto sm:row-start-auto"
              >
                <i className="ri-close-line" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
      {editable && (
        <button
          type="button"
          onClick={add}
          className="flex h-[34px] items-center gap-1.5 self-start rounded-[9px] border border-dashed border-primary/60 px-3 text-sm font-semibold text-primary-soft-fg hover:bg-primary-soft"
        >
          <i className="ri-add-line" aria-hidden />
          Add a price band
        </button>
      )}
    </>
  );
}

function RoleLimits({ rules, onChange }: { rules: AuctionRules; onChange: (v: AuctionRules["roleLimits"]) => void }) {
  const limitFor = (role: PlayerRole) => rules.roleLimits.find((l) => l.role === role) ?? { role, min: 0, max: null };
  const write = (role: PlayerRole, patch: { min?: number; max?: number | null }) =>
    onChange(PLAYER_ROLES.map((r) => (r === role ? { ...limitFor(r), ...patch } : limitFor(r))));

  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <div className="grid grid-cols-[minmax(0,1fr)_112px_112px] gap-3 bg-canvas px-3.5 py-2.5 text-xs font-semibold text-fg-subtle sm:grid-cols-[minmax(0,1fr)_150px_150px]">
        <span>Role</span>
        <span className="text-center">At least</span>
        <span className="text-center">At most</span>
      </div>
      {PLAYER_ROLES.map((role) => {
        const l = limitFor(role);
        return (
          <div key={role} className="grid grid-cols-[minmax(0,1fr)_112px_112px] items-center gap-3 border-t border-line px-3.5 py-2.5 sm:grid-cols-[minmax(0,1fr)_150px_150px]">
            <span className="flex min-w-0 items-center gap-2.5 font-semibold">
              <span className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] bg-primary-soft text-[10px] font-extrabold text-primary-soft-fg">
                {ROLE_SHORT[role]}
              </span>
              <span className="truncate text-sm">{ROLE_LABEL[role]}</span>
            </span>
            <Stepper
              size="sm"
              label={`minimum ${ROLE_LABEL[role]}`}
              value={String(l.min)}
              onDec={() => write(role, { min: Math.max(0, l.min - 1) })}
              onInc={() => write(role, { min: Math.min(l.max ?? rules.maxSquad, l.min + 1) })}
            />
            <Stepper
              size="sm"
              label={`maximum ${ROLE_LABEL[role]}`}
              value={l.max == null ? "No max" : String(l.max)}
              muted={l.max == null}
              onDec={() => write(role, { max: l.max == null ? rules.maxSquad : l.max - 1 < Math.max(l.min, 1) ? null : l.max - 1 })}
              onInc={() => write(role, { max: l.max == null ? null : l.max + 1 > rules.maxSquad ? null : l.max + 1 })}
            />
          </div>
        );
      })}
    </div>
  );
}

// ─── Logic ───────────────────────────────────────────────────────────────────

/** Fills optional fields and lists role limits in a fixed order, so "changed?" compares cleanly. */
function normalise(r: AuctionRules): AuctionRules {
  return {
    pursePerTeam: r.pursePerTeam,
    minSquad: r.minSquad,
    maxSquad: r.maxSquad,
    overseasLimit: r.overseasLimit ?? null,
    allowPurseOverride: r.allowPurseOverride,
    reserveForMinSquad: r.reserveForMinSquad !== false,
    increments: r.increments.map((b) => ({ upTo: b.upTo ?? null, step: b.step })),
    roleLimits: PLAYER_ROLES.map((role) => {
      const l = r.roleLimits.find((x) => x.role === role);
      return { role, min: l?.min ?? 0, max: l?.max ?? null };
    }),
  };
}

/** Lowest base price we know of: the pool, else the registration price list. Null when there is neither. */
function lowestBasePrice(auction: Auction): number | null {
  const prices = auction.players.filter((p) => p.status !== "withdrawn").map((p) => p.basePrice);
  if (prices.length) return Math.min(...prices);
  const reg = Object.values(auction.registration?.basePrices ?? {});
  return reg.length ? Math.min(...reg) : null;
}

function reserveExample(r: AuctionRules, base: number | null): string {
  if (r.reserveForMinSquad === false) return "Off: teams can spend their whole purse on any player.";
  const need = Math.max(0, r.minSquad - 4);
  if (base == null) return `Example: a team with 4 players keeps enough for the ${need} more it needs at base price.`;
  return `Example: a team with 4 players still keeps ${inr(need * base)} for the ${need} it needs at ${inr(base)} base.`;
}

/** Same checks the server makes (blocking), plus a few that only warn. */
function checkRules(r: AuctionRules, base: number | null): Issue[] {
  const issues: Issue[] = [];
  if (r.pursePerTeam <= 0) issues.push({ text: "Set a purse per team.", blocking: true });
  if (r.maxSquad <= 0) issues.push({ text: "Maximum squad must be at least 1.", blocking: true });
  if (r.minSquad > r.maxSquad) issues.push({ text: "Minimum squad is larger than the maximum.", blocking: true });
  const n = r.increments.length;
  if (n === 0) issues.push({ text: "Add at least one price band.", blocking: true });
  if (r.increments.some((b) => !b.step || b.step <= 0)) issues.push({ text: "Every price band needs a raise amount.", blocking: true });
  for (let i = 0; i < n - 1; i++) {
    const up = r.increments[i].upTo ?? 0;
    const prev = i === 0 ? 0 : r.increments[i - 1].upTo ?? 0;
    if (up <= prev) {
      issues.push({ text: `Price bands must go up: band ${i + 1} ends at or below where it starts.`, blocking: true });
      break;
    }
  }
  for (const l of r.roleLimits) {
    if (l.max != null && l.max < l.min) issues.push({ text: `${ROLE_LABEL[l.role]}: the maximum is below the minimum.`, blocking: true });
  }
  const roleMinSum = r.roleLimits.reduce((sum, l) => sum + l.min, 0);
  if (roleMinSum > r.maxSquad) issues.push({ text: `Role minimums add up to ${roleMinSum}, more than the maximum squad of ${r.maxSquad}.`, blocking: false });
  else if (roleMinSum > r.minSquad) issues.push({ text: `Role minimums add up to ${roleMinSum}, more than the minimum squad of ${r.minSquad}.`, blocking: false });
  if (r.reserveForMinSquad !== false && base != null && r.minSquad * base > r.pursePerTeam) {
    issues.push({ text: `The purse can’t cover ${r.minSquad} players at ${inr(base)} base price.`, blocking: false });
  }
  return issues;
}

function shortAmount(n: number): string {
  if (n >= 1_00_00_000) return `${+(n / 1_00_00_000).toFixed(2)} Cr`;
  if (n >= 1_00_000) return `${+(n / 1_00_000).toFixed(1)} L`;
  if (n >= 1000) return `${+(n / 1000).toFixed(1)}K`;
  return String(n);
}
