import { clearSessionCookie, logout, tokenFromRequest } from "@/lib/server/auth";
import { db, dbConfigured } from "@/lib/server/db";
import { errorResponse, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    if (dbConfigured) await logout(db(), tokenFromRequest(req));
    return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie() });
  } catch (e) {
    return errorResponse(e);
  }
}
