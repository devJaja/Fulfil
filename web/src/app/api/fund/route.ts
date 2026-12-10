import { ApiError, errorResponse, json, readJson } from "@/lib/server/http";
import { startFunding } from "@/lib/server/fund";

/**
 * POST /api/fund { kobo, address, email } → a Paystack payment for a naira top-up,
 * priced at the live rate. Refuses up front if the treasury can't cover it.
 */
export async function POST(req: Request) {
  try {
    const body = await readJson(req);
    const raw = typeof body.kobo === "string" ? body.kobo : "";
    if (!/^\d{1,12}$/.test(raw)) throw new ApiError("Enter an amount in naira.");
    const address = typeof body.address === "string" ? body.address.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    return json(await startFunding({ kobo: BigInt(raw), to: address, email, origin: new URL(req.url).origin }));
  } catch (e) {
    return errorResponse(e);
  }
}
