import {
  hashPassword, revokeOtherSessions, tokenFromRequest,
  validatePassword, verifyPassword,
} from "@/lib/server/auth";
import { ApiError, db } from "@/lib/server/db";
import { errorResponse, json, readJson, requireActor } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Ganti kata sandi sendiri. Password ada di `users` bersama PKL, jadi ini
 * juga mengganti password PKL; semua sesi lain (PKL + inventaris) dicabut,
 * sesi yang sedang dipakai tetap hidup.
 */
export async function POST(req: Request) {
  try {
    const actor = await requireActor(req);
    const body = await readJson(req);
    const current = typeof body.current_password === "string" ? body.current_password : "";
    const next = validatePassword(body.new_password);
    const { rows } = await db().query(
      "select password_hash from users where id=$1", [actor.id],
    );
    if (!rows[0] || !(await verifyPassword(current, rows[0].password_hash as string | null)))
      throw new ApiError(401, "Kata sandi saat ini salah.");
    await db().query(
      `update users set password_hash=$2, password_algo='bcrypt',
              must_reset_password=false, failed_login_count=0,
              locked_until=null where id=$1`,
      [actor.id, await hashPassword(next)],
    );
    await revokeOtherSessions(db(), actor.id, tokenFromRequest(req));
    return json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
