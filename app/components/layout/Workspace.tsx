"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Avatar, Logo, cn } from "@/app/components/ui";
import { fetchUserSubscription } from "@/lib/api";
import { getStoredUser, loginHref, logout, requestLogin, type StoredUser } from "@/lib/session";
import { PLAY_STORE_URL } from "@/lib/site";
import { MobileTabBar } from "./MobileTabBar";

/*
 * The signed-in product (home, Stream Studio, auctions, account, plans) lives in one workspace:
 * a slim sidebar on the left, quiet content on the right. The landing site keeps its own look.
 *
 * It is also the front door's last check. proxy.ts only sees that a session cookie exists, so the shell
 * confirms there is a real signed-in user and sends everyone else to /login (and back afterwards).
 * Plans stay readable without an account, since the landing site links there.
 */

const WorkspaceContext = createContext<{ active: boolean; user: StoredUser | null }>({ active: false, user: null });

/** True under WorkspaceShell. Pages that still render AppHeader use it to step aside. */
export const useInWorkspace = () => useContext(WorkspaceContext).active;

/** The signed-in user as the shell knows them, plan included once the server has confirmed it. */
export const useWorkspaceUser = () => useContext(WorkspaceContext).user;

interface NavEntry {
  href: string;
  label: string;
  icon: string;
}

const PRODUCTS: NavEntry[] = [
  { href: "/stream", label: "Stream Studio", icon: "ri-broadcast-line" },
  { href: "/auctions", label: "Auctions", icon: "ri-auction-line" },
];
const PLAYER: NavEntry[] = [{ href: "/auctions/registrations", label: "My registrations", icon: "ri-user-follow-line" }];
const ACCOUNT: NavEntry[] = [
  { href: "/pricing", label: "Plans", icon: "ri-vip-crown-line" },
  { href: "/profile", label: "Profile and billing", icon: "ri-user-line" },
];
const ALL: NavEntry[] = [{ href: "/dashboard", label: "Home", icon: "ri-home-5-line" }, ...PRODUCTS, ...PLAYER, ...ACCOUNT];

/** Pages that may be read without signing in. */
const OPEN = [/^\/pricing\/?$/];

/** The nav entry the current path belongs to: the longest href that prefixes it. */
function activeHref(pathname: string): string | null {
  const hits = ALL.filter((n) => pathname === n.href || pathname.startsWith(n.href + "/"));
  return hits.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const open = OPEN.some((re) => re.test(pathname));
  const [user, setUser] = useState<StoredUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const u = getStoredUser();
    setUser(u);
    setReady(true);
    if (!u && !open) requestLogin();
    // Ask the server who this is and what plan they have. The login reply doesn't carry the plan, so
    // without this a subscriber would read "Free plan" until they happened to open Stream Studio. A dead
    // session answers 401, which sends them back to /login.
    let cancelled = false;
    if (u) {
      fetchUserSubscription(u.id)
        .then((sub) => {
          if (cancelled || !sub) return;
          const has = sub.hasSubscription === true;
          localStorage.setItem("hasSubscription", String(has));
          setUser((cur) => (cur ? { ...cur, hasSubscription: has } : cur));
        })
        .catch(() => {});
    }
    // A plan bought or a name changed elsewhere should show here without a reload.
    const onStorage = () => {
      const next = getStoredUser();
      setUser(next);
      // Signed out in another tab: don't leave this one showing someone's workspace.
      if (!next && !open) requestLogin();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      cancelled = true;
      window.removeEventListener("storage", onStorage);
    };
  }, [open]);

  const current = activeHref(pathname);
  const signedOut = ready && !user;

  // Nothing of the product renders until we know who is looking.
  if (!ready || (signedOut && !open)) {
    return (
      <div className="admin-shell flex min-h-dvh items-center justify-center bg-canvas" role="status" aria-label="Loading">
        <span className="h-5 w-5 animate-spin rounded-full border-2 border-line-strong border-t-fg-muted motion-reduce:animate-none" />
      </div>
    );
  }

  return (
    <WorkspaceContext.Provider value={{ active: true, user }}>
      <div className="admin-shell flex min-h-dvh bg-canvas text-fg">
        <aside className="sticky top-0 hidden h-dvh w-[232px] flex-shrink-0 flex-col gap-5 overflow-y-auto border-r border-line px-3 py-4 md:flex">
          <div className="px-2">
            <Logo size="sm" href={user ? "/dashboard" : "/"} />
          </div>

          {user ? (
            <>
              <nav aria-label="Workspace" className="flex flex-col gap-5">
                <NavGroup items={[ALL[0]]} current={current} />
                <NavGroup label="Products" items={PRODUCTS} current={current} />
                <NavGroup label="As a player" items={PLAYER} current={current} />
                <NavGroup label="Account" items={ACCOUNT} current={current} />
              </nav>

              <div className="mt-auto flex flex-col gap-1">
                <a
                  href={PLAY_STORE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] text-fg-muted transition-colors hover:bg-surface-2/60 hover:text-fg"
                >
                  <i className="ri-smartphone-line text-base text-fg-subtle" aria-hidden />
                  Get the app
                </a>
                <div className="flex items-center gap-1 border-t border-line pt-3">
                  <Link href="/profile" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-surface-2/60">
                    <Avatar name={user.name} size="sm" shape="circle" />
                    <span className="flex min-w-0 flex-col leading-tight">
                      <span className="truncate text-[13px] font-medium text-fg">{user.name}</span>
                      <span className="text-xs text-fg-subtle">{user.hasSubscription ? "Active plan" : "Free plan"}</span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    aria-label="Log out"
                    title="Log out"
                    className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
                  >
                    <i className="ri-logout-box-r-line text-base" aria-hidden />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="mt-auto flex flex-col gap-2 px-2 text-[13px] text-fg-muted">
              <p>Sign in to run streams and auctions.</p>
              <Link href={loginHref(pathname)} className="inline-flex h-8 items-center justify-center rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-fg hover:bg-primary-hover">
                Log in
              </Link>
            </div>
          )}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Phones: just the brand and who you are. Navigation is the bottom tab bar. */}
          <header className="sticky top-0 z-30 flex h-12 items-center justify-between border-b border-line bg-canvas/90 px-4 pt-[env(safe-area-inset-top)] backdrop-blur md:hidden">
            <Logo size="sm" href={user ? "/dashboard" : "/"} />
            {user ? (
              <Link href="/profile" aria-label="Profile and billing">
                <Avatar name={user.name} size="sm" shape="circle" />
              </Link>
            ) : (
              <Link href={loginHref(pathname)} className="text-[13px] font-medium text-primary-soft-fg">
                Log in
              </Link>
            )}
          </header>

          <div className="min-w-0 flex-1">{children}</div>
        </div>
      </div>
      <MobileTabBar signedIn={!!user} />
    </WorkspaceContext.Provider>
  );
}

function NavGroup({ label, items, current }: { label?: string; items: NavEntry[]; current: string | null }) {
  return (
    <div className="flex flex-col gap-0.5">
      {label && <p className="px-2.5 pb-1 text-xs text-fg-subtle">{label}</p>}
      {items.map((item) => {
        const active = item.href === current;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition-colors",
              active ? "bg-surface-2 font-medium text-fg" : "text-fg-muted hover:bg-surface-2/60 hover:text-fg",
            )}
          >
            <i className={cn(item.icon, "text-base", active ? "text-fg" : "text-fg-subtle")} aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}

/**
 * The frame every workspace page sits in: a centered column, with a title row (title, one line of
 * help, actions). Pages that need more room pass `wide`.
 */
export function WorkspacePage({
  title,
  description,
  actions,
  wide,
  children,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <main className={cn("mx-auto flex w-full flex-col gap-6 px-4 pb-16 pt-6 sm:px-8 sm:pt-10", wide ? "max-w-[1120px]" : "max-w-[920px]")}>
      {title && (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-xl font-medium text-fg">{title}</h1>
            {description && <p className="max-w-xl text-[13px] text-fg-subtle">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </main>
  );
}
