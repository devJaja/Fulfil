"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type PointerEvent, type ReactNode } from "react";
import { useAccount } from "wagmi";
import { shortHex } from "@/lib/format";
import { useActivity, useSidebarCollapsed } from "@/lib/local-store";
import { Icon, Mark } from "../icons";
import { Kbd, Skeleton } from "../ui/primitives";
import { cx } from "../ui/cx";
import { activeItem, NAV_GROUPS, SETTINGS_ITEM, type NavItem } from "./nav";
import { AddressAvatar } from "./WalletButton";
import a from "./app.module.css";

/*
 * Geometry: rows sit in a 12px gutter with 15px of left padding, so every icon is centred at
 * x = 36px. The folded rail is 72px wide (see --sb in globals.css), so icons never move when
 * the sidebar opens or folds: only the width animates and the labels fade.
 */

const noSubscribe = () => () => {};
/** "⌘" on Apple devices, "Ctrl " elsewhere; null until the page runs in the browser. */
export function useModKey(): string | null {
  return useSyncExternalStore(
    noSubscribe,
    () => (/Mac|iPhone|iPad|iPod/.test(navigator.userAgent) ? "⌘" : "Ctrl "),
    () => null,
  );
}

const isFolded = () => document.documentElement.dataset.sidebar === "collapsed";

/* ================================================================
   Desktop rail
   ================================================================ */

export function SidebarRail({ mounted, onSearch }: { mounted: boolean; onSearch: () => void }) {
  return (
    <aside
      data-rail=""
      className={cx(
        a.sidebar,
        "fixed inset-y-0 left-0 z-40 hidden w-[var(--sb)] overflow-hidden transition-[width] duration-300 ease-[var(--ease-soft)] motion-reduce:transition-none lg:block",
      )}
    >
      <Suspense fallback={<SidebarContent pathname={null} mounted={false} rail onSearch={onSearch} />}>
        <SidebarWithPath mounted={mounted} rail onSearch={onSearch} />
      </Suspense>
    </aside>
  );
}

interface ContentProps {
  mounted: boolean;
  /** The desktop rail (can fold, shows tooltips). The mobile menu passes false. */
  rail?: boolean;
  onSearch: () => void;
  onNavigate?: () => void;
}

export function SidebarWithPath(props: ContentProps) {
  return <SidebarContent pathname={usePathname()} {...props} />;
}

/* ================================================================
   Content (desktop rail and mobile menu)
   ================================================================ */

interface TipContent {
  label: string;
  hint?: string;
  keys?: string | null;
}

interface TipHandlers {
  onPointerEnter: (e: PointerEvent<HTMLElement>) => void;
  onFocus: (e: FocusEvent<HTMLElement>) => void;
  onPointerLeave: () => void;
  onBlur: () => void;
}

function SidebarContent({ pathname, mounted, rail = false, onSearch, onNavigate }: ContentProps & { pathname: string | null }) {
  const active = activeItem(pathname);
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const mod = useModKey();

  // tooltips: only on the folded rail, where the labels are hidden
  const [tip, setTip] = useState<(TipContent & { top: number }) | null>(null);
  const [tipOpen, setTipOpen] = useState(false);
  const showTip = (el: HTMLElement, t: TipContent) => {
    if (!rail || !isFolded()) return;
    const r = el.getBoundingClientRect();
    setTip({ ...t, top: r.top + r.height / 2 });
    setTipOpen(true);
  };
  const tipEvents = (t: TipContent): TipHandlers => ({
    onPointerEnter: (e: PointerEvent<HTMLElement>) => showTip(e.currentTarget, t),
    onFocus: (e: FocusEvent<HTMLElement>) => showTip(e.currentTarget, t),
    onPointerLeave: () => setTipOpen(false),
    onBlur: () => setTipOpen(false),
  });

  // a soft highlight glides to the hovered row, then settles back on the current page
  const [hovered, setHovered] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const blobRef = useRef<HTMLSpanElement>(null);
  const target = hovered ?? active?.href ?? null;
  useEffect(() => {
    const nav = navRef.current;
    const blob = blobRef.current;
    if (!nav || !blob) return;
    const place = () => {
      const el = target ? nav.querySelector<HTMLElement>(`[data-row="${target}"]`) : null;
      if (!el) {
        blob.style.opacity = "0";
        return;
      }
      // the first time, appear in place instead of growing in from the top
      const first = blob.dataset.placed !== "1";
      if (first) blob.style.transition = "none";
      blob.style.opacity = "1";
      blob.style.height = `${el.offsetHeight}px`;
      blob.style.transform = `translateY(${el.offsetTop}px)`;
      if (first) {
        void blob.offsetHeight; // apply the position before transitions come back on
        blob.style.transition = "";
        blob.dataset.placed = "1";
      }
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(nav);
    return () => ro.disconnect();
  }, [target]);

  const rowEvents = (key: string, t: TipContent) => {
    const tips = tipEvents(t);
    return {
      "data-row": key,
      onPointerEnter: (e: PointerEvent<HTMLElement>) => {
        setHovered(key);
        tips.onPointerEnter(e);
      },
      onFocus: (e: FocusEvent<HTMLElement>) => {
        setHovered(key);
        tips.onFocus(e);
      },
      onPointerLeave: tips.onPointerLeave,
      onBlur: tips.onBlur,
    };
  };

  const navLink = (item: NavItem, badge?: ReactNode) => {
    const on = active?.href === item.href;
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNavigate}
        aria-current={on ? "page" : undefined}
        className={rowClass(on)}
        {...rowEvents(item.href, { label: item.label, hint: item.hint })}
      >
        {on && <ActiveBar />}
        <Icon name={item.icon} className={iconClass(on)} />
        <span className={labelClass}>{item.label}</span>
        {badge}
      </Link>
    );
  };

  return (
    <div className="flex h-full flex-col">
      {/* brand */}
      <div className="flex h-[76px] shrink-0 items-center px-3 pt-2">
        <Link
          href="/"
          onClick={onNavigate}
          aria-label="Fulfil home page"
          className="group flex h-10 items-center gap-2.5 rounded-[12px] pl-[7px] pr-2 outline-none focus-visible:ring-2 focus-visible:ring-lime/50"
          {...tipEvents({ label: "Fulfil home page" })}
        >
          <span className="grid size-[34px] shrink-0 place-items-center rounded-[11px] bg-[linear-gradient(145deg,rgba(207,255,138,.22),rgba(207,255,138,.04))] text-lime shadow-[inset_0_0_0_1px_rgba(207,255,138,.28)] transition-transform duration-500 ease-[var(--ease-spring)] group-hover:-rotate-[10deg] group-hover:scale-105">
            <Mark className="size-[19px]" />
          </span>
          <span className="whitespace-nowrap font-display text-[17px] font-medium tracking-[-0.02em] transition-opacity duration-200 collapsed:opacity-0">
            Fulfil
          </span>
        </Link>
      </div>

      {/* search */}
      <div className="shrink-0 px-3 pb-2">
        <button
          type="button"
          onClick={onSearch}
          aria-label="Search pages, payments and actions"
          aria-keyshortcuts="Control+K Meta+K"
          className="group flex h-10 w-full items-center gap-3 overflow-hidden whitespace-nowrap rounded-[12px] bg-white/[.035] pl-[15px] pr-2 text-[13px] text-white/40 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)] outline-none transition-[background,box-shadow,color] duration-300 hover:bg-white/[.06] hover:text-white/70 hover:shadow-[inset_0_0_0_1px_rgba(207,255,138,.25)] focus-visible:ring-2 focus-visible:ring-lime/50"
          {...tipEvents({ label: "Search", hint: "Pages, payments and actions", keys: mod && `${mod}K` })}
        >
          <Icon name="search" className="size-[18px] shrink-0 text-white/45 transition-colors duration-300 group-hover:text-lime" />
          <span className="flex-1 text-left transition-opacity duration-200 collapsed:opacity-0">Search…</span>
          {rail && mod && <Kbd className="transition-opacity duration-200 collapsed:opacity-0">{mod}K</Kbd>}
        </button>
      </div>

      {/* navigation */}
      <nav
        ref={navRef}
        aria-label="App"
        className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-3 pb-3 [scrollbar-width:none]"
        onPointerLeave={() => setHovered(null)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHovered(null);
        }}
      >
        <span
          ref={blobRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 top-0 rounded-[12px] bg-white/[.06] opacity-0 shadow-[inset_0_0_0_1px_rgba(255,255,255,.05)] transition-[transform,height,opacity] duration-300 ease-[var(--ease-soft)]"
        />

        {NAV_GROUPS.map((group, gi) => (
          <div key={group.label} className="flex flex-col gap-0.5">
            <GroupLabel first={gi === 0}>{group.label}</GroupLabel>
            {group.items.map((item) =>
              navLink(
                item,
                mounted && item.href === "/app/wallet" ? <ProcessingBadge /> : null,
              ),
            )}
          </div>
        ))}

        <div className="min-h-6 flex-1" />

        <div className="flex flex-col gap-0.5 border-t border-white/[.06] pt-3">
          {navLink(SETTINGS_ITEM)}
          <Link href="/#faq" onClick={onNavigate} className={rowClass(false)} {...rowEvents("#help", { label: "Help & FAQ", hint: "Answers to common questions" })}>
            <Icon name="question" className={iconClass(false)} />
            <span className={labelClass}>Help & FAQ</span>
            <Icon name="arrowUpRight" className="size-3.5 shrink-0 text-white/30 opacity-0 transition-opacity duration-200 group-hover:opacity-100 collapsed:hidden" />
          </Link>
          {rail && (
            <button
              type="button"
              onClick={() => {
                setTipOpen(false);
                setCollapsed(!collapsed);
              }}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-keyshortcuts="Control+B Meta+B"
              className={rowClass(false)}
              {...rowEvents("#fold", { label: "Expand sidebar", keys: mod && `${mod}B` })}
            >
              <Icon name="panel" className={iconClass(false)} />
              <span className={labelClass}>Collapse sidebar</span>
              {mod && <Kbd className="transition-opacity duration-200 collapsed:opacity-0">{mod}B</Kbd>}
            </button>
          )}
        </div>
      </nav>

      {/* account */}
      <div className="shrink-0 border-t border-white/[.06] p-3">
        {mounted ? <AccountRow onNavigate={onNavigate} tipEvents={tipEvents} /> : <Skeleton className="h-12 rounded-[14px]" />}
      </div>

      {rail && tip && <RailTooltip tip={tip} open={tipOpen} />}
    </div>
  );
}

/* ================================================================
   Pieces
   ================================================================ */

const rowClass = (on: boolean) =>
  cx(
    "group relative z-10 flex h-10 w-full shrink-0 items-center gap-3 overflow-hidden whitespace-nowrap rounded-[12px] pl-[15px] pr-2.5 text-left text-[13.5px] outline-none transition-colors duration-300 focus-visible:ring-2 focus-visible:ring-lime/50",
    on ? "font-medium text-white" : "text-white/65 hover:text-white",
  );

const iconClass = (on: boolean) =>
  cx("size-[18px] shrink-0 transition-colors duration-300", on ? "text-lime" : "text-white/45 group-hover:text-white");

const labelClass = "min-w-0 flex-1 truncate transition-opacity duration-200 collapsed:opacity-0";

function ActiveBar() {
  return (
    <span
      aria-hidden="true"
      className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-lime shadow-[0_0_10px_rgba(207,255,138,.6)]"
    />
  );
}

function GroupLabel({ children, first }: { children: string; first: boolean }) {
  return (
    <div className={cx("relative flex shrink-0 items-end px-[15px] pb-2", first ? "h-7" : "h-10")}>
      <span className="whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.16em] text-white/30 transition-opacity duration-200 collapsed:opacity-0">
        {children}
      </span>
      {/* the folded rail shows a short rule instead of the label */}
      <span aria-hidden="true" className="absolute inset-x-3 bottom-3 h-px bg-white/[.08] opacity-0 transition-opacity duration-200 collapsed:opacity-100" />
    </div>
  );
}

/** A count on the open sidebar; a dot on the icon when it is folded. */
function CountBadge({ n, label }: { n: number; label: string }) {
  if (!n) return null;
  return (
    <>
      <span
        aria-label={label}
        className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-lime px-1.5 font-mono text-[10px] font-semibold text-[#0b0b0b] transition-opacity duration-200 collapsed:opacity-0"
      >
        {n}
      </span>
      <span
        aria-hidden="true"
        className="absolute left-[28px] top-[8px] size-2 rounded-full bg-lime opacity-0 ring-2 ring-[#080908] transition-opacity duration-200 collapsed:opacity-100"
      />
    </>
  );
}

/** Payments still on their way. */
function ProcessingBadge() {
  const { address } = useAccount();
  const { activity } = useActivity(address);
  const n = activity.filter((a) => a.status === "processing").length;
  return <CountBadge n={n} label={`${n} ${n === 1 ? "payment" : "payments"} processing`} />;
}

function AccountRow({
  onNavigate,
  tipEvents,
}: {
  onNavigate?: () => void;
  tipEvents: (t: TipContent) => TipHandlers;
}) {
  const { address, isConnected } = useAccount();
  if (!isConnected || !address) {
    return (
      <div className="flex h-12 items-center gap-3 overflow-hidden whitespace-nowrap rounded-[14px] pl-2 pr-2.5" {...tipEvents({ label: "Wallet not connected" })}>
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/[.06] text-white/45">
          <Icon name="wallet" className="size-4" />
        </span>
        <span className="text-[12.5px] text-white/45 transition-opacity duration-200 collapsed:opacity-0">Wallet not connected</span>
      </div>
    );
  }
  return (
    <Link
      href="/app/settings"
      onClick={onNavigate}
      className="group flex h-12 items-center gap-3 overflow-hidden whitespace-nowrap rounded-[14px] pl-2 pr-2.5 outline-none transition-[background,box-shadow] duration-300 hover:bg-white/[.05] hover:shadow-[inset_0_0_0_1px_rgba(207,255,138,.2)] focus-visible:ring-2 focus-visible:ring-lime/50"
      {...tipEvents({ label: shortHex(address), hint: "Connected" })}
    >
      <AddressAvatar address={address} className="size-8 shrink-0 transition-transform duration-500 ease-[var(--ease-spring)] group-hover:scale-110" />
      <span className="min-w-0 flex-1 transition-opacity duration-200 collapsed:opacity-0">
        <span className="block truncate font-mono text-[12.5px] text-white">{shortHex(address)}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-white/45">
          <span className="size-1.5 rounded-full bg-lime" aria-hidden="true" />
          Connected
        </span>
      </span>
      <Icon name="chevronRight" strokeWidth={2} className="size-4 shrink-0 text-white/30 transition-[color,transform,opacity] duration-300 group-hover:translate-x-0.5 group-hover:text-lime collapsed:opacity-0" />
    </Link>
  );
}


function RailTooltip({ tip, open }: { tip: TipContent & { top: number }; open: boolean }) {
  return (
    <div
      aria-hidden="true"
      style={{ top: tip.top }}
      className={cx(
        "pointer-events-none fixed left-[calc(var(--sb)+10px)] z-[70] -translate-y-1/2 whitespace-nowrap rounded-[12px] bg-[#141613] px-3 py-2 shadow-[0_14px_34px_rgba(0,0,0,.55),inset_0_0_0_1px_rgba(255,255,255,.09)] transition-[opacity,translate] duration-200 ease-[var(--ease-soft)]",
        open ? "translate-x-0 opacity-100" : "-translate-x-1 opacity-0",
      )}
    >
      <span className="flex items-center gap-2 text-[13px] text-white">
        {tip.label}
        {tip.keys && <Kbd>{tip.keys}</Kbd>}
      </span>
      {tip.hint && <span className="mt-0.5 block text-[11.5px] text-white/50">{tip.hint}</span>}
    </div>
  );
}

