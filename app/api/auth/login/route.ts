import { login, sessionCookie } from "@/lib/server/auth";
import { ApiError, db, dbConfigured } from "@/lib/server/db";
import { errorResponse, json, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Batas percobaan sederhana per instance server (serverless: bukan global).
// Cukup menahan brute-force kasual; bukan pengganti rate-limit di edge.
const attempts = new Map<string, { n: number; until: number }>();

export async function POST(req: Request) {
  try {
    if (!dbConfigured) throw new ApiError(503, "Mode demo: login server tidak aktif (DATABASE_URL kosong).");
    const body = await readJson(req);
    const email = typeof body.email === "string" ? body.email : "";
    const password = typeof body.password === "string" ? body.password : "";
    const key = `${req.headers.get("x-forwarded-for") ?? "?"}|${email.trim().toLowerCase()}`;
    const now = Date.now();
    const rec = attempts.get(key);
    if (rec && rec.until > now && rec.n >= 10)
      throw new ApiError(429, "Terlalu banyak percobaan masuk. Tunggu beberapa menit.");
    try {
      const { actor, token } = await login(db(), email, password);
      attempts.delete(key);
      // Token dikembalikan juga untuk Android (Bearer); web memakai cookie.
      return json({ user: actor, token }, 200, { "Set-Cookie": sessionCookie(token) });
    } catch (e) {
      const next = rec && rec.until > now ? { n: rec.n + 1, until: rec.until } : { n: 1, until: now + 10 * 60_000 };
      attempts.set(key, next);
      throw e;
    }
  } catch (e) {
    return errorResponse(e);
  }
}
