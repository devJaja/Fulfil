/** Small helpers shared by the API route handlers. Server-only. */

/** An error whose message is safe to show the user, with the HTTP status to send. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** Turns any thrown value into a JSON error response. Unknown errors are logged, not leaked. */
export function errorResponse(e: unknown) {
  if (e instanceof ApiError) return json({ error: e.message, code: e.code }, e.status);
  console.error("[api]", e);
  return json({ error: "Something went wrong on our side. Please try again." }, 500);
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw new ApiError("Send a JSON body.");
}
