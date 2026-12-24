import { db } from "@/lib/server/db";
import { errorResponse, json, requireActor } from "@/lib/server/http";
import { fetchAll } from "@/lib/server/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const actor = await requireActor(req);
    return json({ user: actor, data: await fetchAll(db(), actor) });
  } catch (e) {
    return errorResponse(e);
  }
}
