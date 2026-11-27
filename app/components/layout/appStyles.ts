// One small button scale for the signed-in workspace (home, auctions, auction admin): 32px tall, 13px
// medium text, flat. Plain class strings so they work on links, buttons and spans alike.

const base =
  "inline-flex h-8 flex-shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium transition-colors disabled:pointer-events-none disabled:opacity-40";

export const primaryBtn = `${base} bg-primary text-primary-fg hover:bg-primary-hover`;
export const secondaryBtn = `${base} border border-line text-fg hover:bg-surface-2`;
export const softBtn = `${base} bg-surface-2 text-fg hover:bg-surface-3`;
export const ghostBtn = `${base} text-fg-muted hover:bg-surface-2 hover:text-fg`;
