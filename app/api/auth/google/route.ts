import { createHash } from "node:crypto";
import { loginWithGoogle, sessionCookie } from "@/lib/server/auth";
import { ApiError, db, dbConfigured } from "@/lib/server/db";
import { verifyGoogleIdToken } from "@/lib/server/google";
import { errorResponse, json, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    if (!dbConfigured) throw new ApiError(503, "Mode demo: login server tidak aktif (DATABASE_URL kosong).");
    const body = await readJson(req);
    const credential = typeof body.credential === "string" ? body.credential : "";
    const rawNonce = typeof body.nonce === "string" ? body.nonce : "";
    if (!credential) throw new ApiError(400, "Token Google kosong.");
    const expectedNonce = rawNonce
      ? createHash("sha256").update(rawNonce).digest("hex")
      : undefined;
    const identity = await verifyGoogleIdToken(credential, { expectedNonce });
    const { actor, token } = await loginWithGoogle(db(), identity);
    return json({ user: actor, token }, 200, { "Set-Cookie": sessionCookie(token) });
  } catch (e) {
    return errorResponse(e);
  }
}
