import { actorFromToken, tokenFromRequest, type Actor } from "./auth";
import { ApiError, db, dbConfigured, pgError } from "./db";

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export function errorResponse(e: unknown): Response {
  const err = pgError(e);
  return json({ error: err.message }, err.status);
}

/** Baca body JSON dengan batas ukuran; body bukan objek = 422. */
export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 256_000) throw new ApiError(413, "Permintaan terlalu besar.");
  if (!text) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ApiError(422, "Body JSON tidak valid.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw new ApiError(422, "Body harus objek JSON.");
  return parsed as Record<string, unknown>;
}

/** Actor dari cookie sesi (web) atau Bearer token (Android); 401 bila tidak ada. */
export async function requireActor(req: Request): Promise<Actor> {
  if (!dbConfigured) throw new ApiError(503, "Server belum terhubung ke Neon (DATABASE_URL kosong).");
  const actor = await actorFromToken(db(), tokenFromRequest(req));
  if (!actor) throw new ApiError(401, "Sesi berakhir atau belum masuk. Silakan masuk lagi.");
  return actor;
}
