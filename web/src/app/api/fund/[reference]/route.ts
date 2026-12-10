import { claimFunding } from "@/lib/server/fund";
import { errorResponse, json } from "@/lib/server/http";

/**
 * POST /api/fund/:reference → checks the Paystack payment and, once it has succeeded,
 * sends the USDC (once). Safe to call repeatedly: it returns where the top-up stands.
 */
export async function POST(_req: Request, ctx: RouteContext<"/api/fund/[reference]">) {
  try {
    const { reference } = await ctx.params;
    return json(await claimFunding(reference));
  } catch (e) {
    return errorResponse(e);
  }
}
