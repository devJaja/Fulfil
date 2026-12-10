import { describe, expect, it } from "vitest";
import { buildInsights, change, dayStart } from "./insights";
import type { ActivityItem } from "./local-store";

const NOW = new Date(2026, 11, 10, 15, 30).getTime();
const at = (daysAgo: number, hour = 12) => new Date(2026, 11, 10 - daysAgo, hour).getTime();
const usdc = (n: number) => String(BigInt(Math.round(n * 1e6)));

let seq = 0;
function item(p: Partial<ActivityItem> & Pick<ActivityItem, "kind" | "createdAt">): ActivityItem {
  return {
    id: String(++seq),
    status: "success",
    usdc: usdc(10),
    to: p.kind === "naira" ? "ADA OBI" : "0x1111111111111111111111111111111111111111",
    toDetail: p.kind === "naira" ? "GTBank · •••• 6789" : "0x1111…1111",
    ...p,
  };
}

describe("buildInsights", () => {
  it("buckets the last 7 days by local day, today last", () => {
    const d = buildInsights([item({ kind: "naira", createdAt: at(0) }), item({ kind: "crypto", createdAt: at(6), usdc: usdc(5) })], "7d", NOW);
    expect(d.buckets).toHaveLength(7);
    expect(d.buckets[6]!.start).toBe(dayStart(NOW));
    expect(d.buckets[6]!.bank).toBe(BigInt(10e6));
    expect(d.buckets[0]!.crypto).toBe(BigInt(5e6));
    expect(d.to).toBe(dayStart(NOW, 1));
  });

  it("uses 13 weekly buckets for 90 days", () => {
    const d = buildInsights([item({ kind: "naira", createdAt: at(88) })], "90d", NOW);
    expect(d.buckets).toHaveLength(13);
    expect(d.buckets[0]!.bank).toBe(BigInt(10e6));
    expect(d.buckets[12]!.end).toBe(d.to);
  });

  it("totals only money that left the wallet", () => {
    const d = buildInsights(
      [
        item({ kind: "naira", createdAt: at(1), usdc: usdc(100.7), fee: usdc(0.7), kobo: "13650000" }),
        item({ kind: "naira", createdAt: at(2), status: "processing", usdc: usdc(50), fee: usdc(0.35), kobo: "6825000" }),
        item({ kind: "naira", createdAt: at(3), status: "failed", usdc: usdc(999) }),
        item({ kind: "crypto", createdAt: at(1), usdc: usdc(20) }),
      ],
      "7d",
      NOW,
    );
    expect(d.sent).toBe(BigInt(170.7e6));
    expect(d.bank).toEqual({ usdc: BigInt(150.7e6), kobo: BigInt(20475000), count: 2 });
    expect(d.crypto).toEqual({ usdc: BigInt(20e6), count: 1 });
    expect(d.fees).toBe(BigInt(1.05e6));
    expect(d.status).toEqual({ success: 2, processing: 1, failed: 1 });
  });

  it("ignores activity outside the period but compares with the one before", () => {
    const d = buildInsights([item({ kind: "crypto", createdAt: at(10), usdc: usdc(40) }), item({ kind: "crypto", createdAt: at(0), usdc: usdc(60) })], "7d", NOW);
    expect(d.sent).toBe(BigInt(60e6));
    expect(d.prevSent).toBe(BigInt(40e6));
    expect(change(d.sent, d.prevSent)).toBe(50);
    expect(change(d.sent, BigInt(0))).toBeNull();
  });

  it("ranks recipients and finds highlights", () => {
    const d = buildInsights(
      [
        item({ kind: "naira", createdAt: at(1), usdc: usdc(30) }),
        item({ kind: "naira", createdAt: at(2), usdc: usdc(30) }),
        item({ kind: "naira", createdAt: at(3), usdc: usdc(10), to: "BOLA ADE", toDetail: "Kuda · •••• 1234" }),
        item({ kind: "crypto", createdAt: at(1), usdc: usdc(45) }),
      ],
      "30d",
      NOW,
    );
    expect(d.top.map((r) => [r.to, Number(r.usdc) / 1e6, r.count])).toEqual([
      ["ADA OBI", 60, 2],
      ["0x1111111111111111111111111111111111111111", 45, 1],
      ["BOLA ADE", 10, 1],
    ]);
    expect(d.largest?.usdc).toBe(usdc(45));
    expect(d.average).toBe(BigInt(28.75e6));
    expect(d.favouriteBank).toEqual({ name: "GTBank", count: 2 });
    expect(d.busiestWeekday?.day).toBe(new Date(at(1)).getDay());
  });

  it("keeps top-ups apart from money sent", () => {
    const d = buildInsights(
      [
        item({ kind: "fund", createdAt: at(1), usdc: usdc(73), fee: usdc(0.5), to: "Naira top-up", toDetail: "Paystack" }),
        item({ kind: "fund", createdAt: at(2), status: "failed", usdc: usdc(500), to: "Naira top-up", toDetail: "Paystack" }),
        item({ kind: "crypto", createdAt: at(1), usdc: usdc(20) }),
      ],
      "7d",
      NOW,
    );
    expect(d.added).toEqual({ usdc: BigInt(73e6), count: 1 });
    expect(d.sent).toBe(BigInt(20e6));
    expect(d.fees).toBe(BigInt(0.5e6));
    expect(d.status).toEqual({ success: 1, processing: 0, failed: 0 });
    expect(d.top.map((r) => r.kind)).toEqual(["crypto"]);
  });

  it("is empty but well-formed with no activity", () => {
    const d = buildInsights([], "30d", NOW);
    expect(d.buckets).toHaveLength(30);
    expect(d.sent).toBe(BigInt(0));
    expect(d.top).toEqual([]);
    expect(d.largest).toBeNull();
    expect(d.hasAny).toBe(false);
  });
});
