import { actorFromToken, createAppToken, tokenFromRequest } from "@/lib/server/auth";
import { ApiError, db, dbConfigured } from "@/lib/server/db";
import { errorResponse, json } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Token sekali pakai untuk APK, hanya dari sesi web yang sudah login. */
export async function POST(req: Request) {
  try {
    if (!dbConfigured) throw new ApiError(503, "Mode demo: login server tidak aktif.");
    const actor = await actorFromToken(db(), tokenFromRequest(req));
    if (!actor) throw new ApiError(401, "Belum login di web.");
    const token = await createAppToken(db(), actor);
    return json({ token });
  } catch (e) {
    return errorResponse(e);
  }
}
