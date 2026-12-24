import { dbConfigured } from "@/lib/server/db";
import { json } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Mode aplikasi untuk klien: demo (DATABASE_URL kosong) atau neon. Tanpa rahasia. */
export function GET() {
  return json({ mode: dbConfigured ? "neon" : "demo" });
}
