"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useAccount } from "wagmi";
import { explorerAddress, USDC } from "@/lib/chain";
import { formatNgn, formatUsdc, shortHex } from "@/lib/format";
import { useActivity, useSidebarCollapsed } from "@/lib/local-store";
import { Icon, type IconName } from "../icons";
import { Kbd } from "../ui/primitives";
import { useToast } from "../ui/Toaster";
import { cx } from "../ui/cx";
import { ALL_ITEMS } from "./nav";

type Group = "Go to" | "Recent" | "Actions";
const GROUPS: Group[] = ["Go to", "Recent", "Actions"];

interface Command {
  id: string;
  group: Group;
  label: string;
  hint?: string;
  icon: IconName;
  keywords?: string;
  run: () => void;
}

/** Search across pages, the wallet's recent payments and quick actions (⌘K / Ctrl K). */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <Palette onClose={onClose} /> : null;
}

function Palette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { address } = useAccount();
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  const { activity } = useActivity(address);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const commands = useMemo<Command[]>(() => {
    const go = (href: string) => () => router.push(href);
    const pages: Command[] = ALL_ITEMS.map((n) => ({
      id: n.href,
      group: "Go to",
      label: n.label,
      hint: n.hint,
      icon: n.icon,
      keywords: n.keywords,
      run: go(n.href),
    }));

    const payments: Command[] = activity.slice(0, 5).map((a) => ({
      id: `activity-${a.id}`,
      group: "Recent",
      label:
        a.kind === "fund"
          ? `+${formatUsdc(BigInt(a.usdc), { maxDecimals: 2 })} ${USDC.symbol} added`
          : a.kind === "naira" && a.kobo
            ? `${formatNgn(BigInt(a.kobo))} to ${a.to}`
            : `${formatUsdc(BigInt(a.usdc), { maxDecimals: 2 })} ${USDC.symbol} to ${shortHex(a.to)}`,
      hint: `${a.status === "success" ? (a.kind === "fund" ? "Received" : "Sent") : a.status === "failed" ? "Failed" : "Processing"} · ${a.toDetail}`,
      icon: a.kind === "naira" ? "bank" : a.kind === "fund" ? "arrowDownLeft" : "coin",
      keywords: `${a.to} ${a.toDetail} ${a.reference ?? ""} ${a.txHash ?? ""}`,
      run: go("/app/wallet"),
    }));

    const actions: Command[] = [
      {
        id: "fold",
        group: "Actions",
        label: collapsed ? "Expand the sidebar" : "Collapse the sidebar",
        hint: "Keyboard: Ctrl B or ⌘B",
        icon: "panel",
        keywords: "sidebar menu fold",
        run: () => setCollapsed(!collapsed),
      },
      {
        id: "help",
        group: "Actions",
        label: "Help & FAQ",
        hint: "Answers to common questions",
        icon: "question",
        keywords: "support questions faq",
        run: go("/#faq"),
      },
      { id: "site", group: "Actions", label: "Go to the Fulfil website", icon: "globe", keywords: "landing home page", run: go("/") },
    ];
    if (address) {
      actions.unshift(
        {
          id: "copy",
          group: "Actions",
          label: "Copy your wallet address",
          hint: shortHex(address),
          icon: "copy",
          keywords: "address clipboard",
          run: () =>
            navigator.clipboard
              ?.writeText(address)
              .then(() => toast({ kind: "success", title: "Wallet address copied" }))
              .catch(() => toast({ kind: "error", title: "Couldn’t copy", detail: "Your browser blocked the clipboard." })),
        },
        {
          id: "explorer",
          group: "Actions",
          label: "See your wallet on the block explorer",
          hint: "Opens in a new tab",
          icon: "arrowUpRight",
          keywords: "explorer transactions chain",
          run: () => window.open(explorerAddress(address), "_blank", "noopener,noreferrer"),
        },
      );
    }
    return [...pages, ...payments, ...actions];
  }, [router, toast, address, collapsed, setCollapsed, activity]);

  const results = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return commands;
    return commands.filter((c) => {
      const text = `${c.label} ${c.hint ?? ""} ${c.keywords ?? ""} ${c.group}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [commands, query]);

  const active = Math.min(index, Math.max(0, results.length - 1));
  const optionId = (i: number) => `${id}-option-${i}`;

  const run = (c: Command) => {
    onClose();
    c.run();
  };

  // keep the highlighted result in view
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  // lock the page behind, and hand focus back to where it was when the dialog closes
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const html = document.documentElement;
    const overflow = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const n = results.length;
    if (e.key === "ArrowDown" && n) {
      e.preventDefault();
      setIndex((active + 1) % n);
    } else if (e.key === "ArrowUp" && n) {
      e.preventDefault();
      setIndex((active - 1 + n) % n);
    } else if (e.key === "Enter" && results[active]) {
      e.preventDefault();
      run(results[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Tab") {
      e.preventDefault(); // focus stays in the search box while the dialog is open
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[max(56px,12vh)]">
      <button type="button" tabIndex={-1} aria-label="Close search" onClick={onClose} className="absolute inset-0 animate-fade-in bg-black/65 backdrop-blur-[3px]" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        className="relative flex max-h-[min(560px,calc(100vh-96px))] w-full max-w-[620px] animate-pop-in flex-col overflow-hidden rounded-[22px] bg-[#0d0e0c] shadow-[0_30px_80px_rgba(0,0,0,.65),inset_0_0_0_1px_rgba(255,255,255,.09)]"
      >
        <div className="flex shrink-0 items-center gap-3 border-b border-white/[.07] px-5">
          <Icon name="search" className="size-[18px] shrink-0 text-lime" />
          <input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={results.length ? optionId(active) : undefined}
            aria-label="Search pages, payments and actions"
            placeholder="Search pages, payments and actions…"
            spellCheck={false}
            className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-white outline-none placeholder:text-white/35"
          />
          <Kbd>Esc</Kbd>
        </div>

        <div ref={listRef} id={`${id}-list`} role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          {results.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <span className="grid size-10 place-items-center rounded-full bg-white/[.05] text-white/40">
                <Icon name="search" className="size-[18px]" />
              </span>
              <p className="text-[14px] text-white/75">Nothing matches “{query.trim()}”</p>
              <p className="text-[12.5px] text-white/40">Try a page name like “settings”, or an amount.</p>
            </div>
          ) : (
            GROUPS.map((group) => {
              const items = results.filter((c) => c.group === group);
              if (!items.length) return null;
              return (
                <div key={group} role="group" aria-labelledby={`${id}-${group}`} className="pb-1">
                  <div id={`${id}-${group}`} className="px-3 pb-1.5 pt-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-white/30">
                    {group}
                  </div>
                  {items.map((c) => {
                    const i = results.indexOf(c);
                    const on = i === active;
                    return (
                      <div
                        key={c.id}
                        id={optionId(i)}
                        role="option"
                        aria-selected={on}
                        data-index={i}
                        onPointerMove={() => i !== active && setIndex(i)}
                        onClick={() => run(c)}
                        className={cx(
                          "flex cursor-pointer items-center gap-3 rounded-[12px] px-3 py-2 transition-colors duration-150",
                          on ? "bg-white/[.07]" : "bg-transparent",
                        )}
                      >
                        <span
                          className={cx(
                            "grid size-8 shrink-0 place-items-center rounded-[10px] transition-[background,color] duration-200",
                            on ? "bg-lime text-[#0b0b0b]" : "bg-white/[.05] text-white/55",
                          )}
                        >
                          <Icon name={c.icon} className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] text-white">{c.label}</span>
                          {c.hint && <span className="block truncate text-[12px] text-white/45">{c.hint}</span>}
                        </span>
                        <Icon name="corner" className={cx("size-4 shrink-0 text-white/40 transition-opacity", on ? "opacity-100" : "opacity-0")} />
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="flex shrink-0 items-center gap-4 border-t border-white/[.07] px-5 py-2.5 text-[11.5px] text-white/40">
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            to move
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>↵</Kbd>
            to open
          </span>
          <span className="ml-auto hidden items-center gap-1.5 sm:flex">
            <Kbd>Esc</Kbd>
            to close
          </span>
        </div>
      </div>
    </div>
  );
}
