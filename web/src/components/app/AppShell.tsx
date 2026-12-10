"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useAccount, useSwitchChain } from "wagmi";
import { aevum, USDC } from "@/lib/chain";
import { formatUsdc } from "@/lib/format";
import { useHideBalance, useSidebarCollapsed } from "@/lib/local-store";
import { useWallet } from "@/lib/wallet";
import { useMounted } from "@/lib/hooks/useMounted";
import { Coin, MarkSprite } from "../landing/Scene";
import { Icon, Mark } from "../icons";
import { Banner, Button, Card, Kicker, Skeleton } from "../ui/primitives";
import { cx } from "../ui/cx";
import { CommandPalette } from "./CommandPalette";
import { activeItem } from "./nav";
import { SidebarRail, SidebarWithPath } from "./Sidebar";
import { ConnectButton, WalletButton } from "./WalletButton";
import a from "./app.module.css";

/* ================================================================
   Shell
   ================================================================ */

export default function AppShell({ children }: { children: ReactNode }) {
  const mounted = useMounted();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const [searchOpen, setSearchOpen] = useState(false);
  const openSearch = useCallback(() => setSearchOpen(true), []);
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  const [, setCollapsed] = useSidebarCollapsed();

  // ⌘K / Ctrl K: search.  ⌘B / Ctrl B: fold or open the sidebar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        setDrawerOpen(false);
        setSearchOpen((open) => !open);
      } else if (key === "b") {
        e.preventDefault();
        setCollapsed(document.documentElement.dataset.sidebar !== "collapsed");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setCollapsed]);

  return (
    <div className="relative min-h-screen bg-[#050605]">
      <MarkSprite />
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-[radial-gradient(60%_40%_at_75%_-5%,rgba(207,255,138,.07),transparent_70%)]" />
      <a
        href="#main"
        className="sr-only z-[90] rounded-[12px] bg-lime px-4 py-2 font-semibold text-[#0b0b0b] focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>

      <SidebarRail mounted={mounted} onSearch={openSearch} />
      <MobileDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        mounted={mounted}
        onSearch={() => {
          setDrawerOpen(false);
          setSearchOpen(true);
        }}
      />
      <CommandPalette open={searchOpen} onClose={closeSearch} />

      <div className="relative flex min-h-screen flex-col transition-[padding] duration-300 ease-[var(--ease-soft)] motion-reduce:transition-none lg:pl-[var(--sb)]">
        <TopBar mounted={mounted} onMenu={() => setDrawerOpen(true)} onSearch={openSearch} />
        <main id="main" className="flex-1 px-4 pb-10 pt-6 sm:px-6 lg:px-10 lg:pt-8">
          <div className="mx-auto w-full max-w-[1180px]">{children}</div>
        </main>
        <Footer />
      </div>
    </div>
  );
}

/**
 * Wraps every app page. Shows that page's own skeleton until the app is running in the
 * browser and the wallet has reconnected, then the connect card if needed, and finally the page.
 */
export function AppGate({ skeleton, children }: { skeleton: ReactNode; children: ReactNode }) {
  const mounted = useMounted();
  const [ready, setReady] = useState(false);

  // every page opens with its skeleton for a moment (while its data loads), then the content fades in
  useEffect(() => {
    const id = window.setTimeout(() => setReady(true), PAGE_SKELETON_MS);
    return () => window.clearTimeout(id);
  }, []);
  // Next keeps pages you leave alive but hidden (React Activity) instead of unmounting them, so
  // reset here when the page is hidden: coming back to it shows the skeleton again too.
  useLayoutEffect(() => () => setReady(false), []);

  if (!mounted || !ready) return <>{skeleton}</>;
  return (
    <div className="animate-page-in">
      <Gate skeleton={skeleton}>{children}</Gate>
    </div>
  );
}

/** How long a page shows its skeleton when it opens. */
const PAGE_SKELETON_MS = 1000;

function Gate({ skeleton, children }: { skeleton: ReactNode; children: ReactNode }) {
  const { address, isConnected, isConnecting, isReconnecting, chainId } = useAccount();
  const { switchChain, isPending } = useSwitchChain();

  if (isConnecting || isReconnecting) return <>{skeleton}</>;
  if (!isConnected || !address) return <ConnectCard />;

  return (
    <div className="flex flex-col gap-6">
      {chainId !== aevum.id && (
        <Banner
          tone="warn"
          icon="globe"
          title={`Switch to ${aevum.name}`}
          action={
            <Button size="sm" icon="refresh" loading={isPending} onClick={() => switchChain({ chainId: aevum.id })}>
              Switch
            </Button>
          }
        />
      )}
      {children}
    </div>
  );
}

/* ================================================================
   Mobile drawer
   ================================================================ */

function MobileDrawer({ open, onClose, mounted, onSearch }: { open: boolean; onClose: () => void; mounted: boolean; onSearch: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      html.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return (
    <div className={cx("fixed inset-0 z-50 lg:hidden", !open && "pointer-events-none")} inert={!open} aria-hidden={!open}>
      <button
        type="button"
        aria-label="Close menu"
        tabIndex={-1}
        onClick={onClose}
        className={cx("absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity duration-500", open ? "opacity-100" : "opacity-0")}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className={cx(
          a.sidebar,
          "absolute inset-y-0 left-0 w-[290px] max-w-[86vw] shadow-[20px_0_60px_rgba(0,0,0,.5)] transition-transform duration-500 ease-[var(--ease-soft)]",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close menu"
          className="absolute right-3 top-6 z-20 grid size-9 place-items-center rounded-[11px] text-white/55 transition hover:rotate-90 hover:bg-white/[.06] hover:text-white"
        >
          <Icon name="close" className="size-[18px]" />
        </button>
        <Suspense fallback={null}>
          <SidebarWithPath mounted={mounted} onNavigate={onClose} onSearch={onSearch} />
        </Suspense>
      </div>
    </div>
  );
}

/* ================================================================
   Top bar
   ================================================================ */

function TopBar({ mounted, onMenu, onSearch }: { mounted: boolean; onMenu: () => void; onSearch: () => void }) {
  const barRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLSpanElement>(null);

  // compact + more solid once scrolled, with a thin progress line (like the landing header)
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const y = window.scrollY;
      barRef.current?.setAttribute("data-scrolled", String(y > 8));
      if (lineRef.current) lineRef.current.style.transform = `scaleX(${Math.min(1, y / max)})`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 px-3 pt-3 sm:px-5 lg:px-8">
      <div
        ref={barRef}
        className={cx(
          a.glass,
          "group/bar mx-auto flex h-[60px] w-full max-w-[1220px] items-center gap-3 rounded-[20px] pl-3 pr-2.5 transition-[height] duration-500 ease-[var(--ease-soft)] data-[scrolled=true]:h-[54px]",
        )}
      >
        <button
          type="button"
          onClick={onMenu}
          aria-label="Open menu"
          className="grid size-10 place-items-center rounded-[12px] text-white/70 transition hover:bg-white/[.06] hover:text-white lg:hidden"
        >
          <Icon name="menu" className="size-[18px]" />
        </button>
        <Link href="/" className="group flex items-center lg:hidden" aria-label="Fulfil home">
          <span className="grid size-8 place-items-center rounded-[10px] bg-lime/[.12] text-lime shadow-[inset_0_0_0_1px_rgba(207,255,138,.25)] transition-transform duration-500 ease-[var(--ease-spring)] group-hover:-rotate-[10deg]">
            <Mark className="size-[18px]" />
          </span>
        </Link>
        <Suspense fallback={<Breadcrumb pathname={null} />}>
          <BreadcrumbWithPath />
        </Suspense>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onSearch}
            aria-label="Search"
            className="grid size-10 place-items-center rounded-[12px] text-white/70 transition hover:bg-white/[.06] hover:text-white lg:hidden"
          >
            <Icon name="search" className="size-[18px]" />
          </button>
          {mounted ? (
            <>
              <BalancePill />
              <WalletButton />
            </>
          ) : (
            <Skeleton className="h-10 w-40 rounded-[12px]" />
          )}
        </div>
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-5 bottom-0 h-[2px] overflow-hidden rounded-full">
          <span ref={lineRef} className="block h-full origin-left scale-x-0 bg-[linear-gradient(90deg,transparent,#cfff8a_30%,#f8d35b_70%,#ff7a1f)]" />
        </span>
      </div>
    </header>
  );
}

function BreadcrumbWithPath() {
  return <Breadcrumb pathname={usePathname()} />;
}

function Breadcrumb({ pathname }: { pathname: string | null }) {
  const item = activeItem(pathname);
  const isPayment = !!pathname?.startsWith("/app/intents/");
  const crumb = (text: string, href?: string) =>
    href ? (
      <Link href={href} className="rounded-[8px] px-1.5 py-1 text-white/45 transition-colors hover:bg-white/[.05] hover:text-white">
        {text}
      </Link>
    ) : (
      <span className="truncate px-1.5 text-white">{text}</span>
    );
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-0.5 text-[13.5px] sm:flex">
      {crumb("Fulfil", "/")}
      {pathname !== null && <Icon name="chevronRight" className="size-3.5 shrink-0 text-white/25" strokeWidth={2} />}
      {pathname === null ? null : isPayment ? (
        <>
          {crumb("Home", "/app")}
          <Icon name="chevronRight" className="size-3.5 shrink-0 text-white/25" strokeWidth={2} />
          {crumb("Payment")}
        </>
      ) : (
        crumb(item?.label ?? "Home")
      )}
    </nav>
  );
}

function BalancePill() {
  const { isConnected } = useAccount();
  const { usdc, isLoading, isError } = useWallet();
  const [hidden] = useHideBalance();
  if (!isConnected) return null;
  return (
    <Link
      href="/app/wallet"
      className="group hidden h-10 items-center gap-2.5 rounded-[12px] bg-white/[.035] pl-2 pr-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)] transition-[background,box-shadow] duration-300 hover:bg-white/[.06] hover:shadow-[inset_0_0_0_1px_rgba(207,255,138,.3)] sm:flex"
      aria-label="Your USDC balance"
    >
      <span className="grid size-6 place-items-center rounded-[8px] bg-lime text-[#0b0b0b] transition-transform duration-500 ease-[var(--ease-spring)] group-hover:-rotate-12 group-hover:scale-110">
        <Icon name="coin" className="size-3.5" strokeWidth={2} />
      </span>
      {isLoading ? (
        <Skeleton className="h-4 w-16" />
      ) : (
        <span className="font-mono text-[12.5px] text-white">{hidden ? "••••" : isError || usdc === undefined ? "—" : formatUsdc(usdc, { maxDecimals: 2 })}</span>
      )}
      <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-white/40">{USDC.symbol}</span>
    </Link>
  );
}

/* ================================================================
   Connect
   ================================================================ */

function ConnectCard() {
  return (
    <div className="grid min-h-[calc(100vh-260px)] place-items-center py-4">
      <Card className="relative grid w-full max-w-[880px] animate-rise overflow-hidden md:grid-cols-[1.1fr_.9fr]">
        <div className="relative z-10 flex flex-col gap-6 p-8 sm:p-10">
          <Kicker>Get started</Kicker>
          <div>
            <h1 className="font-display text-[clamp(26px,3vw,38px)] font-normal leading-[1.1] tracking-[-0.035em]">Connect your wallet</h1>
            <p className="mt-3 text-[15px] font-light text-white/55">No sign-up. Your wallet is your account.</p>
          </div>
          <ul className="grid gap-2.5 text-[13.5px] text-white/75">
            {["Hold USDC", "Send naira to any bank", "Send USDC to any wallet"].map((t) => (
              <li key={t} className="flex items-center gap-2.5">
                <span className="grid size-5 place-items-center rounded-full bg-lime/15 text-lime">
                  <Icon name="check" className="size-3" strokeWidth={2.6} />
                </span>
                {t}
              </li>
            ))}
          </ul>
          <div>
            <ConnectButton size="lg" />
          </div>
        </div>
        <div className="relative hidden min-h-[360px] items-center justify-center overflow-hidden bg-[radial-gradient(70%_70%_at_50%_45%,rgba(207,255,138,.12),transparent_70%)] md:flex">
          <div className="absolute size-[320px] rounded-full [background:conic-gradient(from_200deg,#ff3b1f,#ff7a1f_60deg,#f8d35b_120deg,#cfff8a_200deg,#8bcc4f_250deg,#ff3b1f_360deg)] [mask:radial-gradient(farthest-side,transparent_calc(100%-12px),#000_calc(100%-11px))]" />
          <div className={cx(a.float, "relative size-0")}>
            <Coin name="connect" size={210} depth={38} warm initial={[52, -30, -26]} />
          </div>
        </div>
      </Card>
    </div>
  );
}

/* ================================================================
   Misc
   ================================================================ */

function Footer() {
  return (
    <footer className="px-4 pb-5 sm:px-6 lg:px-10">
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3 border-t border-white/[.06] pt-4 text-[12px] text-white/45">
        <p className="flex items-center gap-2">
          <Icon name="shieldCheck" className="size-3.5 shrink-0 text-lime/80" />
          Test network · {USDC.symbol} on {aevum.name}
        </p>
        <div className="flex items-center gap-4">
          <Link href="/" className="transition-colors hover:text-lime">
            Home page
          </Link>
          <a href="https://explorer-test.qday.info" target="_blank" rel="noopener noreferrer" className="group inline-flex items-center gap-1 transition-colors hover:text-lime">
            Block explorer <Icon name="arrowUpRight" className="size-3 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </a>
        </div>
      </div>
    </footer>
  );
}
