import { withTx } from "@/lib/server/db";
import { errorResponse, json, readJson, requireActor } from "@/lib/server/http";
import { dispatchMutation } from "@/lib/server/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Satu pintu mutasi web: { action, payload }. Otorisasi di service. */
export async function POST(req: Request) {
  try {
    const actor = await requireActor(req);
    const body = await readJson(req);
    const action = typeof body.action === "string" ? body.action : "";
    const payload = (body.payload ?? {}) as Record<string, unknown>;
    const result = await dispatchMutation(withTx, actor, action, payload);
    return json({ ok: true, result });
  } catch (e) {
    return errorResponse(e);
  }
}
