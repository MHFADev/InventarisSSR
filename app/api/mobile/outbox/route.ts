import { withTx } from "@/lib/server/db";
import { errorResponse, json, readJson, requireActor } from "@/lib/server/http";
import { pushOutbox } from "@/lib/server/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Kirim satu entri antrean offline Android: { entry_id, kind, payload }. */
export async function POST(req: Request) {
  try {
    const actor = await requireActor(req);
    const body = await readJson(req);
    const kind = typeof body.kind === "string" ? body.kind : "";
    const payload = (body.payload ?? {}) as Record<string, unknown>;
    const entryId = typeof body.entry_id === "string" ? body.entry_id : null;
    const result = await pushOutbox(withTx, actor, kind, payload, entryId);
    return json({ ok: true, result });
  } catch (e) {
    return errorResponse(e);
  }
}
