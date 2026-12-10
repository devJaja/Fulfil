"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useBanks, type Bank } from "@/lib/payout/api";
import { Icon } from "../../icons";
import { Spinner } from "../../ui/primitives";
import { cx } from "../../ui/cx";

/** The banks most people send to, shown as quick picks above the full list. */
const POPULAR = ["058", "044", "057", "033", "011", "999992", "999991", "50211", "50515", "035"];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Two-letter monogram tile with a hue picked from the bank code. */
export function BankAvatar({ bank, className }: { bank: Pick<Bank, "code" | "name"> | null; className?: string }) {
  const hue = bank ? (parseInt(bank.code.replace(/\D/g, "").slice(-4) || "0", 10) * 47) % 360 : 0;
  const letters = bank
    ? bank.name
        .replace(/\(.*?\)/g, "")
        .split(/\s+/)
        .filter((w) => /^[A-Za-z0-9]/.test(w) && !/^(of|and|the|plc|ltd|limited|bank|mfb|microfinance)$/i.test(w))
        .slice(0, 2)
        .map((w) => w[0])
        .join("")
        .toUpperCase() || bank.name.slice(0, 2).toUpperCase()
    : "";
  return (
    <span
      aria-hidden="true"
      className={cx("grid shrink-0 place-items-center rounded-[10px] font-mono text-[10.5px] font-semibold text-white", className ?? "size-8")}
      style={bank ? { background: `linear-gradient(145deg, hsl(${hue} 55% 38%), hsl(${(hue + 40) % 360} 60% 22%))` } : { background: "rgba(255,255,255,.06)" }}
    >
      {bank ? letters : <Icon name="bank" className="size-4 text-white/45" />}
    </span>
  );
}

/**
 * Searchable bank picker (combobox). Every Nigerian bank Paystack can pay out to.
 * Type to filter, arrow keys to move, Enter to choose, Escape to close.
 */
export function BankSelect({
  value,
  onChange,
  invalid,
  id: idProp,
}: {
  value: string;
  onChange: (bank: Bank) => void;
  invalid?: boolean;
  id?: string;
}) {
  const banks = useBanks();
  const autoId = useId();
  const id = idProp ?? autoId;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const all = useMemo(() => banks.data ?? [], [banks.data]);
  const selected = all.find((b) => b.code === value) ?? null;
  const popular = useMemo(() => POPULAR.map((c) => all.find((b) => b.code === c)).filter((b): b is Bank => !!b), [all]);

  const results = useMemo(() => {
    const q = norm(query);
    if (!q) return all;
    const starts: Bank[] = [];
    const contains: Bank[] = [];
    for (const b of all) {
      const n = norm(b.name);
      if (n.startsWith(q) || b.code === query.trim()) starts.push(b);
      else if (n.includes(q) || norm(b.slug).includes(q)) contains.push(b);
    }
    return [...starts, ...contains];
  }, [all, query]);

  // close on outside click
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const toggle = () => {
    if (!open) {
      setQuery("");
      setActive(0);
    }
    setOpen(!open);
  };
  const search = (q: string) => {
    setQuery(q);
    setActive(0);
  };

  // keep the active option in view
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (b: Bank) => {
    onChange(b);
    setOpen(false);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (results[active]) choose(results[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div ref={wrap} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggle}
        className={cx(
          "group flex h-14 w-full items-center gap-3 rounded-[17px] bg-white/[.04] pl-3 pr-3.5 text-left shadow-[inset_0_0_0_1px_rgba(255,255,255,.1)] outline-none transition-[box-shadow,background] duration-200 hover:bg-white/[.06]",
          "focus-visible:shadow-[inset_0_0_0_1.5px_rgba(207,255,138,.7),0_0_0_4px_rgba(207,255,138,.08)]",
          open && "bg-white/[.06] shadow-[inset_0_0_0_1.5px_rgba(207,255,138,.7),0_0_0_4px_rgba(207,255,138,.08)]",
          invalid && !open && "shadow-[inset_0_0_0_1.5px_rgba(255,59,31,.6)]",
        )}
      >
        <BankAvatar bank={selected} className="size-9" />
        <span className={cx("min-w-0 flex-1 truncate text-[14.5px]", selected ? "text-white" : "text-white/35")}>
          {selected ? selected.name : banks.isLoading ? "Loading banks…" : "Select bank"}
        </span>
        {banks.isLoading ? (
          <Spinner className="size-4 text-white/40" />
        ) : (
          <Icon name="chevronDown" strokeWidth={2} className={cx("size-4 shrink-0 text-white/45 transition-transform duration-300", open && "rotate-180 text-lime")} />
        )}
      </button>

      {open && (
        <div className="absolute inset-x-0 top-[calc(100%+8px)] z-50 flex max-h-[min(440px,70vh)] animate-pop-in flex-col overflow-hidden rounded-[20px] bg-[#0d0e0c]/97 shadow-[0_0_0_1px_rgba(255,255,255,.09),inset_0_1px_0_rgba(255,255,255,.06),0_30px_80px_rgba(0,0,0,.6)] backdrop-blur-2xl">
          <div className="border-b border-white/[.07] p-2">
            <div className="flex h-11 items-center gap-2.5 rounded-[13px] bg-white/[.045] px-3 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)] focus-within:shadow-[inset_0_0_0_1.5px_rgba(207,255,138,.55)]">
              <Icon name="search" className="size-4 shrink-0 text-white/45" />
              <input
                ref={input}
                role="combobox"
                aria-expanded="true"
                aria-controls={`${id}-list`}
                aria-activedescendant={results[active] ? `${id}-opt-${results[active].code}` : undefined}
                aria-autocomplete="list"
                autoFocus
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={onKey}
                placeholder={`Search ${all.length || ""} banks`}
                className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-white outline-none placeholder:text-white/30"
              />
              {query && (
                <button type="button" aria-label="Clear search" onClick={() => search("")} className="grid size-6 place-items-center rounded-full text-white/45 hover:bg-white/10 hover:text-white">
                  <Icon name="close" className="size-3.5" />
                </button>
              )}
            </div>
            {!query && popular.length > 0 && (
              <div className="mt-2 flex gap-1.5 overflow-x-auto px-0.5 pb-0.5 [scrollbar-width:none]">
                {popular.map((b) => (
                  <button
                    key={b.code}
                    type="button"
                    onClick={() => choose(b)}
                    className={cx(
                      "flex h-8 shrink-0 items-center gap-1.5 rounded-full pl-1 pr-3 text-[12px] transition",
                      b.code === value ? "bg-lime text-[#0b0b0b]" : "bg-white/[.05] text-white/75 hover:bg-white/[.09] hover:text-white",
                    )}
                  >
                    <BankAvatar bank={b} className="size-6 rounded-full text-[8.5px]" />
                    {shortName(b.name)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {banks.isError ? (
            <div className="grid gap-3 p-6 text-center text-[13px] text-white/60">
              Couldn’t load banks.
              <button type="button" onClick={() => banks.refetch()} className="mx-auto rounded-full bg-white/[.07] px-3 py-1.5 text-lime hover:bg-white/10">
                Try again
              </button>
            </div>
          ) : results.length === 0 ? (
            <p className="p-6 text-center text-[13px] text-white/50">No bank matches “{query}”</p>
          ) : (
            <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Banks" className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
              {results.map((b, i) => {
                const on = b.code === value;
                return (
                  <li
                    key={b.code}
                    id={`${id}-opt-${b.code}`}
                    data-i={i}
                    role="option"
                    aria-selected={on}
                    onPointerMove={() => setActive(i)}
                    onClick={() => choose(b)}
                    className={cx(
                      "flex cursor-pointer items-center gap-3 rounded-[12px] px-2 py-2 text-[13.5px] transition-colors duration-150",
                      i === active ? "bg-white/[.07] text-white" : "text-white/75",
                    )}
                  >
                    <BankAvatar bank={b} />
                    <span className="min-w-0 flex-1 truncate">
                      <Highlight text={b.name} query={query} />
                    </span>
                    {on && <Icon name="check" strokeWidth={2.4} className="size-4 shrink-0 text-lime" />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

const shortName = (name: string) =>
  name
    .replace(/\(.*?\)/g, "")
    .replace(/\b(Bank|Limited|Plc|PLC|Ltd|Nigeria|Digital Services|Microfinance)\b/g, "")
    .replace(/\s+/g, " ")
    .trim() || name;

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-[3px] bg-lime/20 text-lime">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}
