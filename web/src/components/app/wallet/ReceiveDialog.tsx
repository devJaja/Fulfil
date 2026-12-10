"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { encode } from "uqr";
import { aevum, explorerAddress, USDC } from "@/lib/chain";
import { Icon, Mark } from "../../icons";
import { Button } from "../../ui/primitives";

/** QR code drawn as rounded modules, with the Fulfil mark in the middle (high error correction). */
function QrCode({ value, size = 216 }: { value: string; size?: number }) {
  const { data, n } = useMemo(() => {
    const qr = encode(value, { ecc: "H", border: 0 });
    return { data: qr.data, n: qr.size };
  }, [value]);
  const hole = Math.ceil(n * 0.22) | 1;
  const start = Math.floor((n - hole) / 2);
  const inHole = (x: number, y: number) => x >= start && x < start + hole && y >= start && y < start + hole;
  const finder = (x: number, y: number) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);

  return (
    <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} width={size} height={size} role="img" aria-label="Wallet address QR code" className="rounded-[18px] bg-white">
      {data.flatMap((row, y) =>
        row.map((on, x) => (on && !inHole(x, y) && !finder(x, y) ? <rect key={`${x}-${y}`} x={x + 0.08} y={y + 0.08} width={0.84} height={0.84} rx={0.3} fill="#0b0b0b" /> : null)),
      )}
      {[
        [0, 0],
        [n - 7, 0],
        [0, n - 7],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <rect x={x + 0.5} y={y + 0.5} width={6} height={6} rx={1.8} fill="none" stroke="#0b0b0b" strokeWidth={1} />
          <rect x={x + 2} y={y + 2} width={3} height={3} rx={0.9} fill="#0b0b0b" />
        </g>
      ))}
    </svg>
  );
}

/** Receive sheet: QR, full address and copy. */
export function ReceiveDialog({ open, address, onClose }: { open: boolean; address: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  const share = async () => {
    try {
      await navigator.share?.({ title: "My wallet address", text: address });
    } catch {
      /* dismissed */
    }
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(400px,calc(100%-24px))] rounded-[30px] bg-[#0d0e0c] p-0 text-white shadow-[0_0_0_1px_rgba(255,255,255,.08),0_40px_100px_rgba(0,0,0,.7)] backdrop:bg-black/70 backdrop:backdrop-blur-sm open:animate-rise"
    >
      <div className="flex flex-col items-center gap-5 p-6 text-center">
        <div className="flex w-full items-center justify-between">
          <span className="w-9" />
          <h2 className="font-display text-[18px] font-normal tracking-[-0.03em]">Receive {USDC.symbol}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid size-9 place-items-center rounded-full text-white/55 transition hover:rotate-90 hover:bg-white/[.07] hover:text-white">
            <Icon name="close" className="size-[18px]" />
          </button>
        </div>

        <div className="relative rounded-[24px] bg-white p-3 shadow-[0_30px_60px_-30px_rgba(207,255,138,.5)]">
          {open && <QrCode value={address} />}
          <span className="absolute left-1/2 top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[13px] bg-[#0b0b0b] text-lime shadow-[0_0_0_4px_#fff]">
            <Mark className="size-6" />
          </span>
        </div>

        <span className="inline-flex items-center gap-2 rounded-full bg-yellow/10 px-3 py-1.5 text-[12px] text-yellow shadow-[inset_0_0_0_1px_rgba(248,211,91,.25)]">
          <Icon name="alert" className="size-3.5" />
          Only {USDC.symbol} on {aevum.name}
        </span>

        <p className="w-full break-all rounded-[16px] bg-white/[.04] px-4 py-3 font-mono text-[12.5px] leading-relaxed text-white/85 shadow-[inset_0_0_0_1px_rgba(255,255,255,.07)]">
          <span className="text-lime">{address.slice(0, 6)}</span>
          {address.slice(6, -4)}
          <span className="text-lime">{address.slice(-4)}</span>
        </p>

        <div className="flex w-full gap-2">
          <Button size="lg" className="min-w-0 flex-1" icon={copied ? "check" : "copy"} onClick={copy}>
            {copied ? "Copied" : "Copy address"}
          </Button>
          {typeof navigator !== "undefined" && "share" in navigator && (
            <Button variant="secondary" size="lg" onClick={share} aria-label="Share">
              <Icon name="arrowUpRight" className="size-4" />
            </Button>
          )}
        </div>
        <a href={explorerAddress(address)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12px] text-white/45 transition hover:text-lime">
          View on explorer <Icon name="arrowUpRight" className="size-3" />
        </a>
      </div>
    </dialog>
  );
}
