import { db } from "@/lib/server/db";
import { errorResponse, json, requireActor } from "@/lib/server/http";
import { mobileBootstrap } from "@/lib/server/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Data awal Android: master + barang + pinjaman (Bearer token). */
export async function GET(req: Request) {
  try {
    const actor = await requireActor(req);
    return json(await mobileBootstrap(db(), actor));
  } catch (e) {
    return errorResponse(e);
  }
}
