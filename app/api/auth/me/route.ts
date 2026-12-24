import { actorFromToken, tokenFromRequest } from "@/lib/server/auth";
import { db, dbConfigured } from "@/lib/server/db";
import { errorResponse, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    if (!dbConfigured) return json({ mode: "demo", user: null });
    const user = await actorFromToken(db(), tokenFromRequest(req));
    return json({ mode: "neon", user });
  } catch (e) {
    return errorResponse(e);
  }
}
