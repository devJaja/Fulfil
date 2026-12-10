import { connection } from "next/server";
import { APP_FEE_BPS } from "@/lib/payout/math";
import { errorResponse, json } from "@/lib/server/http";
import { getRate } from "@/lib/server/rate";

/** GET /api/rate: live kobo per 1 USDC, plus the app fee. */
export async function GET() {
  await connection();
  try {
    const { rate, source, updatedAt } = await getRate();
    return json({ rate: rate.toString(), source, updatedAt, feeBps: Number(APP_FEE_BPS) });
  } catch (e) {
    return errorResponse(e);
  }
}
