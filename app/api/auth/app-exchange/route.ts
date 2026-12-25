import { exchangeAppToken } from "@/lib/server/auth";
import { ApiError, db, dbConfigured } from "@/lib/server/db";
import { errorResponse, json, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tukar token app sekali pakai jadi sesi API normal (Bearer). */
export async function POST(req: Request) {
  try {
    if (!dbConfigured) throw new ApiError(503, "Mode demo: login server tidak aktif.");
    const body = await readJson(req);
    const token = typeof body.token === "string" ? body.token : "";
    const { actor, token: sessionToken } = await exchangeAppToken(db(), token);
    return json({ user: actor, token: sessionToken });
  } catch (e) {
    return errorResponse(e);
  }
}
