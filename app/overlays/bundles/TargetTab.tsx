interface ChaseFlags {
  firstInnings: boolean;
  matchComplete?: boolean;
  superOverPending?: boolean;
  superOverActive?: boolean;
}

/** Space the tab takes above a bar, for anything else that pops up from there. */
export const TARGET_TAB_H = 44;

/** The main match is being chased: not the first innings, a result, a tie or a super over. */
export function isChase(s: ChaseFlags): boolean {
  return !s.firstInnings && !s.matchComplete && !s.superOverPending && !s.superOverActive;
}

/**
 * "TARGET 188" centred on top of a score bar, second innings only. Goes directly inside the bar's outer
 * (positioned, unclipped) box; each template passes its own colours.
 */
export function TargetTab({
  state,
  target,
  bg,
  labelColor,
  color,
  border,
  font,
  floating = false,
}: {
  state: ChaseFlags;
  target: number;
  bg: string;
  labelColor: string;
  color: string;
  border?: string;
  font?: string;
  /** For bars with rounded corners: a separate pill just above, instead of a tab joined to the bar. */
  floating?: boolean;
}) {
  if (!isChase(state)) return null;
  return (
    <div
      style={{
        position: "absolute",
        zIndex: 1, // above the shadow the bar throws upwards
        left: "50%",
        bottom: "100%",
        transform: "translateX(-50%)",
        marginBottom: floating ? 8 : 0,
        height: floating ? TARGET_TAB_H - 8 : TARGET_TAB_H,
        padding: "0 26px",
        display: "flex",
        alignItems: "center",
        gap: 12,
        whiteSpace: "nowrap",
        fontFamily: font,
        background: bg,
        border,
        borderBottom: floating ? border : "none",
        borderRadius: floating ? 999 : "12px 12px 0 0",
        boxShadow: floating ? "0 6px 18px rgba(0,0,0,0.3)" : "0 -6px 18px rgba(0,0,0,0.3)",
      }}
    >
      <span style={{ color: labelColor, fontSize: 18, fontWeight: 700, letterSpacing: "0.14em", lineHeight: 1 }}>TARGET</span>
      <span style={{ color, fontSize: 28, fontWeight: 800, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{target}</span>
    </div>
  );
}
