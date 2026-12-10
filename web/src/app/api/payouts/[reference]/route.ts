import { connection, type NextRequest } from "next/server";
import { REFERENCE_RE } from "@/lib/payout/math";
import { ApiError, errorResponse, json } from "@/lib/server/http";
import { findTransfer } from "@/lib/server/paystack";

/** GET /api/payouts/fulfil_… → the Paystack status of one payout. */
export async function GET(_req: NextRequest, ctx: RouteContext<"/api/payouts/[reference]">) {
  await connection();
  try {
    const { reference } = await ctx.params;
    if (!REFERENCE_RE.test(reference)) throw new ApiError("Unknown payout.", 404);
    const transfer = await findTransfer(reference);
    if (!transfer) throw new ApiError("Unknown payout.", 404);
    return json({ reference, status: transfer.status, kobo: String(transfer.amount) });
  } catch (e) {
    return errorResponse(e);
  }
}
