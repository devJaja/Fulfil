import { MAX_PAYOUT_KOBO, MIN_PAYOUT_KOBO } from "@/lib/payout/math";
import { paystackSecret, treasuryAddress } from "@/lib/server/config";
import { ApiError, errorResponse, json, readJson } from "@/lib/server/http";
import { issueQuote } from "@/lib/server/quote";
import { getRate } from "@/lib/server/rate";

/**
 * POST /api/quote { kobo } → a signed price for paying that many kobo to a bank.
 * Refuses when payouts aren't configured, so nobody sends USDC that can't be paid out.
 */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const raw = typeof body.kobo === "string" ? body.kobo : "";
    if (!/^\d{1,12}$/.test(raw)) throw new ApiError("Enter an amount in naira.");
    const kobo = BigInt(raw);
    if (kobo < MIN_PAYOUT_KOBO) throw new ApiError("Minimum is ₦100.");
    if (kobo > MAX_PAYOUT_KOBO) throw new ApiError("Maximum is ₦5,000,000.");

    paystackSecret();
    const treasury = treasuryAddress();
    const { rate } = await getRate();
    return json(issueQuote(kobo, rate, treasury));
  } catch (e) {
    return errorResponse(e);
  }
}
