import { randomUUID } from "node:crypto";
import { can, canManageUser } from "./access";
import { hashPassword, revokeSessions, validatePassword, type Actor } from "./auth";
import { ApiError, type Queryable, type TxRunner } from "./db";
import type { AppData, Role } from "../types";
import { emptyData } from "../types";

/**
 * Logika server inventaris di atas Postgres (Neon). Menggantikan gabungan
 * Supabase client + RLS + RPC inv_* lama:
 * - otorisasi per role dicek di sini (access.ts), bukan di klien;
 * - stok in/out/transfer, pinjam/kembali, approve opname adalah transaksi
 *   SQL atomik (SELECT ... FOR UPDATE) setara RPC lama;
 * - audit ditulis eksplisit di transaksi yang sama (pengganti trigger lama;
 *   password_hash tidak pernah masuk audit/respons).
 * Semua fungsi inti menerima Queryable agar bisa diuji harness mock (pg-mem).
 */

type Row = Record<string, unknown>;
const ROLES: Role[] = ["owner", "admin", "staff", "viewer"];
const CONDITIONS = ["good", "minor_damage", "major_damage", "lost", "disposed"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------- validasi input (jangan percaya klien) ----------
const bad = (msg: string) => new ApiError(422, msg);
function str(v: unknown, field: string, max = 500): string {
  if (typeof v !== "string" || !v.trim()) throw bad(`${field} wajib diisi.`);
  if (v.length > max) throw bad(`${field} terlalu panjang.`);
  return v.trim();
}
const optStr = (v: unknown, max = 2000): string =>
  typeof v === "string" ? v.slice(0, max) : "";
function uuid(v: unknown, field: string): string {
  if (typeof v !== "string" || !UUID_RE.test(v)) throw bad(`${field} tidak valid.`);
  return v;
}
const optUuid = (v: unknown, field: string): string | null =>
  v === null || v === undefined || v === "" ? null : uuid(v, field);
function int(v: unknown, field: string, min = 0): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isInteger(n) || n < min) throw bad(`${field} harus bilangan bulat >= ${min}.`);
  return n;
}
function num(v: unknown, field: string): number {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  if (!Number.isFinite(n) || n < 0) throw bad(`${field} harus angka >= 0.`);
  return n;
}
function oneOf(v: unknown, allowed: string[], field: string): string {
  if (typeof v !== "string" || !allowed.includes(v)) throw bad(`${field} tidak valid.`);
  return v;
}
const dateOrNull = (v: unknown): string | null =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;

function requireCan(actor: Actor, action: Parameters<typeof can>[1]) {
  if (!can(actor.role, action))
    throw new ApiError(403, "Peran akun ini tidak mengizinkan aksi tersebut.");
}

async function audit(
  db: Queryable, actor: Actor, action: string, entity: string, id: string,
  before: unknown = null, after: unknown = null,
) {
  await db.query(
    `insert into inv_audit_logs (user_id, action, entity_type, entity_id, before_json, after_json)
     values ($1,$2,$3,$4,$5::jsonb,$6::jsonb)`,
    [actor.id, action, entity, id, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null],
  );
}

async function one(db: Queryable, sql: string, params: unknown[]): Promise<Row | null> {
  const { rows } = await db.query(sql, params);
  return rows[0] ?? null;
}

// ---------- baca semua (web) ----------
const NUMERIC_KEYS = new Set([
  "purchase_price", "salvage_value", "unit_cost", "cost", "conversion_factor",
]);
const DATE_ONLY_KEYS = new Set([
  "purchase_date", "warranty_end_date", "expiry_date", "schedule_date", "completed_date",
]);
function normalize(rows: Row[]): Row[] {
  return rows.map((r) => {
    const out: Row = {};
    for (const [k, v] of Object.entries(r)) {
      if (v instanceof Date) out[k] = DATE_ONLY_KEYS.has(k) ? v.toISOString().slice(0, 10) : v.toISOString();
      else if (typeof v === "string" && NUMERIC_KEYS.has(k)) out[k] = Number(v);
      else if (typeof v === "string" && DATE_ONLY_KEYS.has(k)) out[k] = v.slice(0, 10);
      else out[k] = v;
    }
    return out;
  });
}

export async function fetchAll(db: Queryable, actor: Actor): Promise<AppData> {
  requireCan(actor, "read");
  const q = async (sql: string) => normalize((await db.query(sql)).rows);
  const data = emptyData();
  // Email dari users bersama; role/is_active/full_name inventaris dari inv_profiles.
  data.profiles = (await q(
    `select p.id, u.email, p.full_name, p.role, p.is_active, p.created_at
       from inv_profiles p join users u on u.id = p.id
      order by p.created_at`,
  )) as unknown as AppData["profiles"];
  data.locations = (await q(
    "select * from inv_locations where deleted_at is null order by name",
  )) as unknown as AppData["locations"];
  data.categories = (await q(
    "select * from inv_categories where deleted_at is null order by name",
  )) as unknown as AppData["categories"];
  data.units = (await q("select * from inv_units order by name")) as unknown as AppData["units"];
  data.items = (await q(
    "select * from inv_items where deleted_at is null order by name",
  )) as unknown as AppData["items"];
  data.batches = (await q(
    "select * from inv_item_batches order by expiry_date nulls last, created_at",
  )) as unknown as AppData["batches"];
  data.movements = (await q(
    "select * from inv_stock_movements order by created_at desc limit 2000",
  )) as unknown as AppData["movements"];
  data.loans = (await q(
    "select * from inv_loans order by checkout_at desc limit 2000",
  )) as unknown as AppData["loans"];
  data.maintenance = (await q(
    "select * from inv_maintenance_records order by schedule_date desc limit 2000",
  )) as unknown as AppData["maintenance"];
  data.opnameSessions = (await q(
    "select * from inv_opname_sessions order by created_at desc limit 200",
  )) as unknown as AppData["opnameSessions"];
  data.opnameEntries = (await q(
    "select * from inv_opname_entries order by created_at limit 5000",
  )) as unknown as AppData["opnameEntries"];
  // Audit hanya admin/owner (setara RLS lama); staff/viewer dapat [].
  data.audit = can(actor.role, "read_audit")
    ? ((await q("select * from inv_audit_logs order by created_at desc limit 2000")) as unknown as AppData["audit"])
    : [];
  const settings = await q("select key, value from inv_app_settings");
  for (const r of settings) data.settings[String(r.key)] = r.value;
  return data;
}

// ---------- barang & master ----------
const ITEM_FIELDS = [
  "item_type", "code", "serial_number", "name", "category_id", "location_id",
  "unit_id", "condition", "status", "purchase_price", "salvage_value",
  "useful_life_months", "purchase_date", "warranty_end_date", "min_stock",
  "notes", "photo_urls",
] as const;

function cleanItem(input: Row): Row {
  const out: Row = {};
  if ("item_type" in input) out.item_type = oneOf(input.item_type, ["fixed_asset", "consumable"], "Tipe barang");
  if ("code" in input) out.code = str(input.code, "Kode barang", 100);
  if ("name" in input) out.name = str(input.name, "Nama barang", 300);
  if ("serial_number" in input) out.serial_number = optStr(input.serial_number, 200) || null;
  for (const f of ["category_id", "location_id", "unit_id"] as const)
    if (f in input) out[f] = optUuid(input[f], f);
  if ("condition" in input) out.condition = oneOf(input.condition, CONDITIONS, "Kondisi");
  if ("status" in input)
    out.status = oneOf(input.status, ["available", "borrowed", "maintenance", "retired"], "Status");
  for (const f of ["purchase_price", "salvage_value"] as const)
    if (f in input) out[f] = num(input[f], f);
  if ("useful_life_months" in input)
    out.useful_life_months = input.useful_life_months == null || input.useful_life_months === ""
      ? null : int(input.useful_life_months, "Umur manfaat", 1);
  for (const f of ["purchase_date", "warranty_end_date"] as const)
    if (f in input) out[f] = dateOrNull(input[f]);
  if ("min_stock" in input) out.min_stock = int(input.min_stock, "Stok minimum");
  if ("notes" in input) out.notes = optStr(input.notes);
  if ("photo_urls" in input)
    out.photo_urls = Array.isArray(input.photo_urls)
      ? input.photo_urls.filter((x) => typeof x === "string").slice(0, 20) : [];
  return out;
}

async function insertRow(db: Queryable, table: string, row: Row): Promise<Row> {
  const cols = Object.keys(row);
  const sql = `insert into ${table} (${cols.join(",")}) values (${cols.map((_, i) => `$${i + 1}`).join(",")}) returning *`;
  const { rows } = await db.query(sql, cols.map((c) => row[c]));
  return normalize(rows)[0];
}
async function updateRow(db: Queryable, table: string, id: string, row: Row): Promise<Row> {
  const cols = Object.keys(row);
  if (cols.length === 0) throw bad("Tidak ada perubahan.");
  const sql = `update ${table} set ${cols.map((c, i) => `${c}=$${i + 2}`).join(",")} where id=$1 returning *`;
  const { rows } = await db.query(sql, [id, ...cols.map((c) => row[c])]);
  if (!rows[0]) throw new ApiError(404, "Data tidak ditemukan.");
  return normalize(rows)[0];
}

export async function saveItem(
  db: Queryable, actor: Actor, input: Row, opts: { clientIdUpsert?: boolean } = {},
): Promise<Row> {
  requireCan(actor, "operate");
  const clean = cleanItem(input);
  const id = input.id ? uuid(input.id, "id barang") : null;
  const existing = id ? await one(db, "select * from inv_items where id=$1 and deleted_at is null for update", [id]) : null;
  if (id && !existing && !opts.clientIdUpsert) throw new ApiError(404, "Barang tidak ditemukan.");

  if (existing) {
    // current_stock TIDAK pernah diubah lewat edit barang (hanya transaksi
    // stok/opname) — menutup celah lama di mana update REST bisa menulis stok.
    if (clean.status && clean.status !== existing.status) {
      const active = await one(db, "select id from inv_loans where item_id=$1 and status='active'", [id]);
      if (active && clean.status !== "borrowed")
        throw bad("Barang sedang dipinjam; status hanya berubah lewat pengembalian.");
      if (!active && clean.status === "borrowed")
        throw bad("Status dipinjam hanya lewat transaksi pinjam.");
    }
    const updated = await updateRow(db, "inv_items", id!, clean);
    await audit(db, actor, "update", "inv_items", id!, existing, updated);
    return updated;
  }
  for (const f of ["item_type", "code", "name"] as const)
    if (!(f in clean)) throw bad(`${f} wajib diisi untuk barang baru.`);
  const initialStock = clean.item_type === "consumable" ? int(input.current_stock ?? 0, "Stok awal") : 0;
  const row: Row = {
    condition: "good", status: "available", purchase_price: 0, salvage_value: 0,
    min_stock: 0, notes: "", serial_number: null, category_id: null,
    location_id: null, unit_id: null, photo_urls: [], ...clean,
    current_stock: initialStock, created_by: actor.id,
  };
  if (id) row.id = id;
  const created = await insertRow(db, "inv_items", row);
  if (initialStock > 0) {
    await db.query(
      `insert into inv_stock_movements (item_id, movement_type, qty_delta, to_location_id, ref_doc, notes, performed_by)
       values ($1,'in',$2,$3,'STOK-AWAL','Stok awal barang baru',$4)`,
      [created.id, initialStock, created.location_id ?? null, actor.id],
    );
  }
  await audit(db, actor, "create", "inv_items", String(created.id), null, created);
  return created;
}

export async function deleteItem(db: Queryable, actor: Actor, idRaw: unknown) {
  requireCan(actor, "operate"); // soft-delete = update, setara RLS lama
  const id = uuid(idRaw, "id barang");
  const existing = await one(db, "select * from inv_items where id=$1 and deleted_at is null for update", [id]);
  if (!existing) throw new ApiError(404, "Barang tidak ditemukan.");
  const active = await one(db, "select id from inv_loans where item_id=$1 and status='active'", [id]);
  if (active) throw bad("Barang sedang dipinjam, tidak bisa dihapus.");
  await db.query("update inv_items set deleted_at=now() where id=$1", [id]);
  await audit(db, actor, "delete", "inv_items", id, existing, null);
  return { ok: true };
}

const MASTER_FIELDS: Record<string, string[]> = {
  inv_locations: ["parent_id", "code", "name", "notes"],
  inv_categories: ["parent_id", "name", "default_type", "notes"],
  inv_units: ["code", "name", "base_unit_id", "conversion_factor"],
};
function cleanMaster(kind: string, input: Row): Row {
  const out: Row = {};
  for (const f of MASTER_FIELDS[kind]) {
    if (!(f in input)) continue;
    if (f === "parent_id" || f === "base_unit_id") out[f] = optUuid(input[f], f);
    else if (f === "default_type") out[f] = oneOf(input[f], ["fixed_asset", "consumable"], "Tipe default");
    else if (f === "conversion_factor") out[f] = Math.max(num(input[f], f), 0.0001);
    else if (f === "notes") out[f] = optStr(input[f]);
    else out[f] = str(input[f], f, 200);
  }
  return out;
}

export async function saveMaster(db: Queryable, actor: Actor, kind: string, input: Row) {
  requireCan(actor, "operate");
  if (!MASTER_FIELDS[kind]) throw bad("Jenis master tidak valid.");
  const clean = cleanMaster(kind, input);
  const id = input.id ? uuid(input.id, "id master") : null;
  if (id) {
    const before = await one(db, `select * from ${kind} where id=$1`, [id]);
    if (!before) throw new ApiError(404, "Data master tidak ditemukan.");
    if (clean.parent_id === id) throw bad("Induk tidak boleh dirinya sendiri.");
    const updated = await updateRow(db, kind, id, clean);
    await audit(db, actor, "update", kind, id, before, updated);
    return updated;
  }
  const created = await insertRow(db, kind, clean);
  await audit(db, actor, "create", kind, String(created.id), null, created);
  return created;
}

export async function deleteMaster(db: Queryable, actor: Actor, kind: string, idRaw: unknown) {
  if (!MASTER_FIELDS[kind]) throw bad("Jenis master tidak valid.");
  const id = uuid(idRaw, "id master");
  const before = await one(db, `select * from ${kind} where id=$1`, [id]);
  if (!before) throw new ApiError(404, "Data master tidak ditemukan.");
  const usedSql =
    kind === "inv_locations"
      ? "select 1 from inv_items where location_id=$1 and deleted_at is null union select 1 from inv_locations where parent_id=$1 and deleted_at is null limit 1"
      : kind === "inv_categories"
        ? "select 1 from inv_items where category_id=$1 and deleted_at is null union select 1 from inv_categories where parent_id=$1 and deleted_at is null limit 1"
        : "select 1 from inv_items where unit_id=$1 and deleted_at is null limit 1";
  if (await one(db, usedSql, [id]))
    throw bad("Masih dipakai barang/turunan, penghapusan diblokir.");
  if (kind === "inv_units") {
    requireCan(actor, "hard_delete"); // DELETE baris: admin/owner (RLS lama)
    await db.query("delete from inv_units where id=$1", [id]);
  } else {
    requireCan(actor, "operate"); // soft-delete = update
    await db.query(`update ${kind} set deleted_at=now() where id=$1`, [id]);
  }
  await audit(db, actor, "delete", kind, id, before, null);
  return { ok: true };
}

// ---------- transaksi stok atomik (setara RPC lama) ----------
async function lockItem(db: Queryable, id: string): Promise<Row> {
  const item = await one(db, "select * from inv_items where id=$1 and deleted_at is null for update", [id]);
  if (!item) throw new ApiError(404, "Barang tidak ditemukan.");
  return item;
}

export async function stockIn(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "operate");
  const itemId = uuid(p.item_id, "id barang");
  const qty = int(p.qty, "Qty masuk", 1);
  const item = await lockItem(db, itemId);
  if (item.item_type !== "consumable") throw bad("Stok masuk hanya untuk barang habis pakai.");
  let batchId: string | null = null;
  const batchCode = optStr(p.batch_code, 100).trim();
  if (batchCode) {
    const batch = await one(
      db,
      `insert into inv_item_batches (item_id, location_id, batch_code, expiry_date, unit_cost, qty_cached)
       values ($1,$2,$3,$4,$5,$6)
       on conflict (item_id, batch_code) do update
         set qty_cached = inv_item_batches.qty_cached + excluded.qty_cached,
             expiry_date = coalesce(excluded.expiry_date, inv_item_batches.expiry_date),
             unit_cost = case when excluded.unit_cost > 0 then excluded.unit_cost else inv_item_batches.unit_cost end
       returning *`,
      [itemId, item.location_id ?? null, batchCode, dateOrNull(p.expiry_date), num(p.unit_cost ?? 0, "Harga satuan"), qty],
    );
    batchId = String(batch!.id);
  }
  await db.query("update inv_items set current_stock=$2 where id=$1", [itemId, Number(item.current_stock) + qty]);
  const move = await one(
    db,
    `insert into inv_stock_movements (item_id,batch_id,movement_type,qty_delta,to_location_id,ref_doc,notes,performed_by)
     values ($1,$2,'in',$3,$4,$5,$6,$7) returning *`,
    [itemId, batchId, qty, item.location_id ?? null, optStr(p.ref_doc, 200), optStr(p.notes), actor.id],
  );
  await audit(db, actor, "stock_in", "inv_items", itemId, null, move);
  return normalize([move!])[0];
}

/** Kurangi batch FEFO (kedaluwarsa terdekat dulu), lalu FIFO. */
async function deductBatches(db: Queryable, itemId: string, qty: number) {
  let remaining = qty;
  const { rows } = await db.query(
    `select * from inv_item_batches where item_id=$1 and qty_cached>0
      order by expiry_date nulls last, created_at for update`,
    [itemId],
  );
  for (const b of rows) {
    if (remaining <= 0) break;
    const take = Math.min(Number(b.qty_cached), remaining);
    await db.query("update inv_item_batches set qty_cached=$2 where id=$1", [b.id, Number(b.qty_cached) - take]);
    remaining -= take;
  }
}

export async function stockOut(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "operate");
  const itemId = uuid(p.item_id, "id barang");
  const qty = int(p.qty, "Qty keluar", 1);
  const item = await lockItem(db, itemId);
  if (item.item_type !== "consumable") throw bad("Stok keluar hanya untuk barang habis pakai.");
  if (Number(item.current_stock) < qty)
    throw bad(`Stok tidak cukup: tersedia ${item.current_stock}, diminta ${qty}.`);
  await deductBatches(db, itemId, qty);
  await db.query("update inv_items set current_stock=$2 where id=$1", [itemId, Number(item.current_stock) - qty]);
  const move = await one(
    db,
    `insert into inv_stock_movements (item_id,movement_type,qty_delta,from_location_id,ref_doc,notes,performed_by)
     values ($1,'out',$2,$3,$4,$5,$6) returning *`,
    [itemId, -qty, item.location_id ?? null, optStr(p.ref_doc, 200), optStr(p.notes), actor.id],
  );
  await audit(db, actor, "stock_out", "inv_items", itemId, null, move);
  return normalize([move!])[0];
}

export async function stockTransfer(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "operate");
  const itemId = uuid(p.item_id, "id barang");
  const toLocationId = uuid(p.to_location_id, "Lokasi tujuan");
  const item = await lockItem(db, itemId);
  const loc = await one(db, "select id from inv_locations where id=$1 and deleted_at is null", [toLocationId]);
  if (!loc) throw new ApiError(404, "Lokasi tujuan tidak ditemukan.");
  await db.query("update inv_items set location_id=$2 where id=$1", [itemId, toLocationId]);
  await db.query("update inv_item_batches set location_id=$2 where item_id=$1", [itemId, toLocationId]);
  const qty = item.item_type === "consumable" ? Math.max(Number(item.current_stock), 1) : 1;
  const move = await one(
    db,
    `insert into inv_stock_movements (item_id,movement_type,qty_delta,from_location_id,to_location_id,notes,performed_by)
     values ($1,'transfer',$2,$3,$4,$5,$6) returning *`,
    [itemId, qty, item.location_id ?? null, toLocationId, optStr(p.notes), actor.id],
  );
  await audit(db, actor, "transfer", "inv_items", itemId, null, move);
  return normalize([move!])[0];
}

// ---------- pinjam / kembali atomik ----------
export async function loanCheckout(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "operate");
  const itemId = uuid(p.item_id, "id barang");
  const borrower = str(p.borrower_name, "Nama peminjam", 200);
  const item = await lockItem(db, itemId);
  if (item.item_type !== "fixed_asset") throw bad("Hanya aset tetap yang bisa dipinjam.");
  if (item.status !== "available") throw bad(`Aset tidak tersedia (status: ${item.status}).`);
  const dueAt = typeof p.due_at === "string" && p.due_at ? p.due_at : null;
  if (!dueAt || Number.isNaN(Date.parse(dueAt))) throw bad("Tanggal jatuh tempo tidak valid.");
  const loan = await one(
    db,
    `insert into inv_loans (item_id,borrower_name,borrower_contact,borrower_unit,due_at,checkout_condition,notes,created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
    [itemId, borrower, optStr(p.borrower_contact, 200), optStr(p.borrower_unit, 200), dueAt, item.condition, optStr(p.notes), actor.id],
  );
  await db.query("update inv_items set status='borrowed' where id=$1", [itemId]);
  await audit(db, actor, "check_out", "inv_loans", String(loan!.id), null, loan);
  return normalize([loan!])[0];
}

export async function loanCheckin(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "operate");
  const loanId = uuid(p.loan_id, "id pinjaman");
  const condition = oneOf(p.checkin_condition ?? "good", CONDITIONS, "Kondisi kembali");
  const loan = await one(db, "select * from inv_loans where id=$1 for update", [loanId]);
  if (!loan) throw new ApiError(404, "Pinjaman tidak ditemukan.");
  if (loan.status !== "active") throw bad("Pinjaman sudah ditutup.");
  const notes = optStr(p.notes);
  const updated = await one(
    db,
    `update inv_loans set status=$2, checkin_at=now(), checkin_condition=$3,
       notes = case when $4='' then notes else notes || ' | Kembali: ' || $4 end
     where id=$1 returning *`,
    [loanId, condition === "lost" ? "lost" : "returned", condition, notes],
  );
  const status =
    condition === "major_damage" || condition === "minor_damage" ? "maintenance"
    : condition === "lost" || condition === "disposed" ? "retired" : "available";
  await db.query("update inv_items set condition=$2, status=$3 where id=$1", [loan.item_id, condition, status]);
  await audit(db, actor, "check_in", "inv_loans", loanId, loan, updated);
  return normalize([updated!])[0];
}

// ---------- maintenance ----------
export async function saveMaintenance(db: Queryable, actor: Actor, input: Row) {
  requireCan(actor, "operate");
  const clean: Row = {};
  if ("item_id" in input) clean.item_id = uuid(input.item_id, "id barang");
  if ("schedule_date" in input) {
    clean.schedule_date = dateOrNull(input.schedule_date);
    if (!clean.schedule_date) throw bad("Tanggal jadwal tidak valid.");
  }
  if ("completed_date" in input) clean.completed_date = dateOrNull(input.completed_date);
  if ("interval_months" in input)
    clean.interval_months = input.interval_months == null || input.interval_months === ""
      ? null : int(input.interval_months, "Interval", 1);
  if ("vendor" in input) clean.vendor = optStr(input.vendor, 200);
  if ("cost" in input) clean.cost = num(input.cost, "Biaya");
  if ("description" in input) clean.description = optStr(input.description);
  if ("status" in input)
    clean.status = oneOf(input.status, ["scheduled", "in_progress", "done", "cancelled"], "Status maintenance");
  const id = input.id ? uuid(input.id, "id maintenance") : null;
  if (id) {
    const before = await one(db, "select * from inv_maintenance_records where id=$1", [id]);
    if (!before) throw new ApiError(404, "Data maintenance tidak ditemukan.");
    const updated = await updateRow(db, "inv_maintenance_records", id, clean);
    await audit(db, actor, "update", "inv_maintenance_records", id, before, updated);
    return updated;
  }
  if (!clean.item_id || !clean.schedule_date) throw bad("Barang dan tanggal jadwal wajib diisi.");
  const created = await insertRow(db, "inv_maintenance_records", {
    vendor: "", cost: 0, description: "", status: "scheduled", ...clean, created_by: actor.id,
  });
  await audit(db, actor, "create", "inv_maintenance_records", String(created.id), null, created);
  return created;
}

// ---------- opname ----------
export async function createOpname(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "operate");
  const title = str(p.title, "Judul opname", 300);
  const locationId = optUuid(p.location_id, "Lokasi opname");
  const { rows: scope } = await db.query(
    `select id, item_type, current_stock from inv_items
      where deleted_at is null and ($1::uuid is null or location_id=$1) order by name`,
    [locationId],
  );
  if (scope.length === 0) throw bad("Tidak ada barang di cakupan lokasi itu.");
  const session = await insertRow(db, "inv_opname_sessions", {
    title, location_id: locationId, status: "draft", notes: optStr(p.notes), created_by: actor.id,
  });
  for (const item of scope) {
    await db.query(
      `insert into inv_opname_entries (session_id,item_id,expected_qty) values ($1,$2,$3)`,
      [session.id, item.id, item.item_type === "consumable" ? Number(item.current_stock) : 1],
    );
  }
  await audit(db, actor, "create", "inv_opname_sessions", String(session.id), null, session);
  return session;
}

export async function updateOpnameEntry(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "operate");
  const entryId = uuid(p.entry_id ?? p.id, "id baris opname");
  const entry = await one(
    db,
    `select e.*, s.status as session_status from inv_opname_entries e
       join inv_opname_sessions s on s.id=e.session_id where e.id=$1`,
    [entryId],
  );
  if (!entry) throw new ApiError(404, "Baris opname tidak ditemukan.");
  // Kunci sesi agar approve bersamaan tidak balapan dengan hitungan ini.
  await one(db, "select id from inv_opname_sessions where id=$1 for update", [entry.session_id]);
  if (entry.session_status === "approved") throw bad("Sesi sudah di-approve, tidak bisa diubah.");
  if (entry.session_status === "cancelled") throw bad("Sesi dibatalkan, tidak bisa diubah.");
  const counted = p.counted_qty === null || p.counted_qty === undefined || p.counted_qty === ""
    ? null : int(p.counted_qty, "Qty hitung");
  const updated = await updateRow(db, "inv_opname_entries", entryId, {
    counted_qty: counted,
    found_location_id: optUuid(p.found_location_id, "Lokasi ditemukan"),
    counted_by: actor.id,
    counted_at: new Date().toISOString(),
  });
  return updated;
}

const OPNAME_TRANSITIONS: Record<string, string[]> = {
  draft: ["submitted", "cancelled"],
  submitted: ["draft", "cancelled"],
  approved: [],
  cancelled: [],
};
export async function setOpnameStatus(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "operate");
  const sessionId = uuid(p.session_id, "id sesi opname");
  const status = oneOf(p.status, ["draft", "submitted", "cancelled"], "Status opname");
  const session = await one(db, "select * from inv_opname_sessions where id=$1 for update", [sessionId]);
  if (!session) throw new ApiError(404, "Sesi opname tidak ditemukan.");
  if (!OPNAME_TRANSITIONS[String(session.status)]?.includes(status))
    throw bad(`Sesi berstatus ${session.status} tidak bisa diubah ke ${status}.`);
  const updated = await updateRow(db, "inv_opname_sessions", sessionId, { status });
  await audit(db, actor, "update", "inv_opname_sessions", sessionId, session, updated);
  return updated;
}

export async function approveOpname(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "approve_opname");
  const sessionId = uuid(p.session_id, "id sesi opname");
  const session = await one(db, "select * from inv_opname_sessions where id=$1 for update", [sessionId]);
  if (!session) throw new ApiError(404, "Sesi opname tidak ditemukan.");
  if (session.status === "approved") throw bad("Sesi opname sudah di-approve.");
  if (session.status === "cancelled") throw bad("Sesi opname dibatalkan.");
  const { rows: entries } = await db.query(
    `select e.* from inv_opname_entries e
      where e.session_id=$1 and e.counted_qty is not null
      order by e.item_id`,
    [sessionId],
  );
  for (const rawEntry of entries) {
    // Kunci baris barang satu per satu (urutan item_id: anti-deadlock).
    const item = await lockItem(db, String(rawEntry.item_id));
    const entry: Row = { ...rawEntry, item_type: item.item_type, current_stock: item.current_stock, item_location_id: item.location_id };
    if (entry.item_type === "consumable") {
      const diff = Number(entry.counted_qty) - Number(entry.current_stock);
      if (diff !== 0) {
        if (diff < 0) await deductBatches(db, String(entry.item_id), -diff);
        await db.query("update inv_items set current_stock=$2 where id=$1", [entry.item_id, entry.counted_qty]);
        await db.query(
          `insert into inv_stock_movements (item_id,movement_type,qty_delta,ref_doc,notes,performed_by)
           values ($1,'adjust',$2,$3,$4,$5)`,
          [entry.item_id, diff, `OPNAME-${sessionId.slice(0, 8)}`,
           `Penyesuaian opname: ${session.title ?? ""}`, actor.id],
        );
      }
    }
    if (entry.found_location_id && entry.found_location_id !== entry.item_location_id) {
      await db.query("update inv_items set location_id=$2 where id=$1", [entry.item_id, entry.found_location_id]);
      await db.query("update inv_item_batches set location_id=$2 where item_id=$1", [entry.item_id, entry.found_location_id]);
    }
  }
  const updated = await one(
    db,
    `update inv_opname_sessions set status='approved', approved_by=$2, approved_at=now()
      where id=$1 returning *`,
    [sessionId, actor.id],
  );
  await audit(db, actor, "opname_approve", "inv_opname_sessions", sessionId, session, updated);
  return normalize([updated!])[0];
}

// ---------- pengguna & settings ----------
async function guardLastOwner(db: Queryable, target: Row, newRole: string, newActive: boolean) {
  if (target.role === "owner" && (newRole !== "owner" || !newActive)) {
    const other = await one(
      db,
      "select count(*)::int as n from inv_profiles where role='owner' and is_active and id<>$1",
      [target.id],
    );
    if (Number(other?.n ?? 0) === 0)
      throw bad("Owner aktif terakhir tidak boleh diturunkan/dinonaktifkan.");
  }
}

const PROFILE_SELECT = `select p.id, u.email, p.full_name, p.role, p.is_active, p.created_at
  from inv_profiles p join users u on u.id = p.id`;

export async function updateProfileRole(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "manage_users");
  const profileId = uuid(p.profile_id, "id pengguna");
  const role = oneOf(p.role, ROLES, "Role") as Role;
  const isActive = Boolean(p.is_active);
  const target = await one(db, `${PROFILE_SELECT} where p.id=$1 for update`, [profileId]);
  if (!target) throw new ApiError(404, "Pengguna tidak ditemukan.");
  if (!canManageUser(actor.role, target.role as Role, role))
    throw new ApiError(403, actor.role === "admin"
      ? "Admin hanya boleh mengelola staff/viewer." : "Tidak berhak mengubah role ini.");
  await guardLastOwner(db, target, role, isActive);
  await db.query("update inv_profiles set role=$2, is_active=$3 where id=$1", [
    profileId, role, isActive,
  ]);
  // Nonaktif inventaris hanya mencabut sesi inventaris; sesi PKL tetap hidup.
  if (!isActive) await revokeSessions(db, profileId);
  const updated = await one(db, `${PROFILE_SELECT} where p.id=$1`, [profileId]);
  await audit(db, actor, "update", "inv_profiles", profileId, target, updated);
  return normalize([updated!])[0];
}

/**
 * Beri akses inventaris. Transaksional (dipanggil di dalam runTx dispatch):
 * - Email belum ada di users bersama -> buat users (email+password bcrypt)
 *   DAN inv_profiles dalam transaksi yang sama; gagal satu, batal semua.
 *   Password wajib untuk akun baru.
 * - Email sudah punya akun (mis. PKL) tapi belum inv_profiles -> hanya buat
 *   inv_profiles; password akun yang ada TIDAK ditimpa (password di form
 *   diabaikan, boleh kosong). Hasil membawa existing_account=true.
 * - Sudah punya inv_profiles -> 409.
 */
export async function addProfileAccess(
  db: Queryable, actor: Actor, p: Row,
): Promise<Row & { existing_account: boolean }> {
  requireCan(actor, "manage_users");
  const role = oneOf(p.role, ROLES, "Role") as Role;
  if (!canManageUser(actor.role, role, role))
    throw new ApiError(403, actor.role === "admin"
      ? "Admin hanya boleh memberi role staff/viewer." : "Tidak berhak memberi akses.");
  const email = str(p.email, "Email", 200).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad("Email tidak valid.");
  const fullName = optStr(p.full_name, 200);
  const existingUser = await one(
    db, "select id from users where lower(email) = $1 for update", [email],
  );
  if (existingUser && await one(db, "select id from inv_profiles where id=$1", [existingUser.id]))
    throw new ApiError(409, "Email itu sudah punya akses inventaris.");
  let userId: string;
  let existingAccount = false;
  if (existingUser) {
    userId = String(existingUser.id);
    existingAccount = true;
  } else {
    const password = validatePassword(p.password);
    const createdUser = await one(
      db,
      `insert into users (email, password_hash, password_algo, must_reset_password)
       values ($1,$2,'bcrypt',false) returning id`,
      [email, await hashPassword(password)],
    );
    userId = String(createdUser!.id);
  }
  await db.query(
    `insert into inv_profiles (id, full_name, role, is_active) values ($1,$2,$3,true)`,
    [userId, fullName, role],
  );
  const created = await one(db, `${PROFILE_SELECT} where p.id=$1`, [userId]);
  await audit(db, actor, "create", "inv_profiles", userId, null, {
    ...created, existing_account: existingAccount,
  });
  return { ...normalize([created!])[0], existing_account: existingAccount };
}

export async function resetProfilePassword(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "manage_users");
  const profileId = uuid(p.profile_id, "id pengguna");
  const password = validatePassword(p.password);
  const target = await one(
    db,
    `select p.id, u.email, p.role from inv_profiles p join users u on u.id = p.id
      where p.id=$1 for update`,
    [profileId],
  );
  if (!target) throw new ApiError(404, "Pengguna tidak ditemukan.");
  if (!canManageUser(actor.role, target.role as Role, target.role as Role))
    throw new ApiError(403, "Admin hanya boleh mereset password staff/viewer.");
  // Password ada di users bersama: reset ini juga mengganti password PKL-nya,
  // jadi SEMUA sesi (PKL + inventaris) dicabut.
  await db.query(
    `update users set password_hash=$2, password_algo='bcrypt',
            must_reset_password=false, failed_login_count=0,
            locked_until=null where id=$1`,
    [profileId, await hashPassword(password)],
  );
  await revokeSessions(db, profileId, "all");
  await audit(db, actor, "reset_password", "inv_profiles", profileId, null, { email: target.email });
  return { ok: true };
}

export async function saveSettings(db: Queryable, actor: Actor, p: Row) {
  requireCan(actor, "write_settings");
  const settings = p.settings;
  if (!settings || typeof settings !== "object" || Array.isArray(settings))
    throw bad("Settings tidak valid.");
  for (const [key, value] of Object.entries(settings as Row)) {
    if (!/^[a-z0-9_]{1,64}$/i.test(key)) throw bad(`Kunci settings tidak valid: ${key}`);
    await db.query(
      `insert into inv_app_settings (key, value, updated_by) values ($1,$2::jsonb,$3)
       on conflict (key) do update set value=excluded.value, updated_by=excluded.updated_by`,
      [key, JSON.stringify(value ?? {}), actor.id],
    );
  }
  await audit(db, actor, "update", "inv_app_settings", "", null, settings);
  return { ok: true };
}

// ---------- dispatch mutasi web ----------
export async function dispatchMutation(
  runTx: TxRunner, actor: Actor, action: string, p: Row,
): Promise<unknown> {
  return runTx(async (db) => {
    switch (action) {
      case "saveItem": return saveItem(db, actor, p);
      case "deleteItem": return deleteItem(db, actor, p.id);
      case "stockIn": return stockIn(db, actor, p);
      case "stockOut": return stockOut(db, actor, p);
      case "transfer": return stockTransfer(db, actor, p);
      case "checkout": return loanCheckout(db, actor, p);
      case "checkin": return loanCheckin(db, actor, p);
      case "saveMaster": return saveMaster(db, actor, String(p.kind), (p.row ?? {}) as Row);
      case "deleteMaster": return deleteMaster(db, actor, String(p.kind), p.id);
      case "saveMaintenance": return saveMaintenance(db, actor, p);
      case "createOpname": return createOpname(db, actor, p);
      case "updateOpnameEntry": return updateOpnameEntry(db, actor, p);
      case "setOpnameStatus": return setOpnameStatus(db, actor, p);
      case "approveOpname": return approveOpname(db, actor, p);
      case "updateProfileRole": return updateProfileRole(db, actor, p);
      case "addProfileAccess": return addProfileAccess(db, actor, p);
      case "resetProfilePassword": return resetProfilePassword(db, actor, p);
      case "saveSettings": return saveSettings(db, actor, p);
      default: throw bad(`Aksi tidak dikenal: ${action}`);
    }
  });
}

// ---------- Android: bootstrap + outbox idempoten ----------
export async function mobileBootstrap(db: Queryable, actor: Actor) {
  requireCan(actor, "read");
  const q = async (sql: string) => normalize((await db.query(sql)).rows);
  const [categories, locations, units, items, loans] = await Promise.all([
    q("select id,name,default_type from inv_categories where deleted_at is null order by name"),
    q("select id,code,name from inv_locations where deleted_at is null order by name"),
    q("select id,code,name from inv_units order by name"),
    q(`select i.id,i.item_type,i.code,i.serial_number,i.name,i.category_id,i.location_id,i.unit_id,
              i.condition,i.status,i.purchase_price,i.min_stock,i.current_stock,i.notes,
              c.name as category_name, l.name as location_name, u.code as unit_code, u.name as unit_name
         from inv_items i
         left join inv_categories c on c.id=i.category_id
         left join inv_locations l on l.id=i.location_id
         left join inv_units u on u.id=i.unit_id
        where i.deleted_at is null order by i.name`),
    q(`select ln.id,ln.item_id,ln.borrower_name,ln.borrower_unit,ln.checkout_at,ln.due_at,
              ln.checkin_at,ln.checkin_condition,ln.status,ln.notes,
              i.name as item_name, i.code as item_code
         from inv_loans ln join inv_items i on i.id=ln.item_id
        order by ln.checkout_at desc limit 2000`),
  ]);
  return { categories, locations, units, items, loans };
}

/** Payload antrean lama memakai prefix p_ (RPC Supabase); terima keduanya. */
function normalizePayload(p: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(p)) out[k.startsWith("p_") ? k.slice(2) : k] = v;
  return out;
}

async function applyOutbox(db: Queryable, actor: Actor, kind: string, raw: Row): Promise<unknown> {
  const p = normalizePayload(raw);
  switch (kind) {
    case "item_upsert": {
      if ("category" in raw || "location" in raw || "unit" in raw || "stock" in raw)
        throw bad("Antrean format lama tidak bisa dikirim. Hapus entri ini, lalu ulangi aksinya dari data terbaru.");
      return saveItem(db, actor, p, { clientIdUpsert: true });
    }
    case "rpc_stock_in":
    case "stock_in": return stockIn(db, actor, p);
    case "rpc_stock_out":
    case "stock_out": return stockOut(db, actor, p);
    case "rpc_stock_transfer":
    case "stock_transfer": return stockTransfer(db, actor, p);
    case "rpc_loan_checkout":
    case "loan_checkout": return loanCheckout(db, actor, p);
    case "rpc_loan_checkin":
    case "loan_checkin": return loanCheckin(db, actor, p);
    case "opname_session": {
      requireCan(actor, "operate");
      const id = uuid(p.id, "id sesi opname");
      const existing = await one(db, "select * from inv_opname_sessions where id=$1", [id]);
      if (existing) return normalize([existing])[0];
      const created = await insertRow(db, "inv_opname_sessions", {
        id, title: str(p.title, "Judul opname", 300),
        location_id: optUuid(p.location_id, "Lokasi opname"),
        status: "submitted", notes: optStr(p.notes), created_by: actor.id,
      });
      await audit(db, actor, "create", "inv_opname_sessions", id, null, created);
      return created;
    }
    case "opname_entry": {
      requireCan(actor, "operate");
      const sessionId = uuid(p.session_id, "id sesi opname");
      const itemId = uuid(p.item_id, "id barang");
      const session = await one(db, "select status from inv_opname_sessions where id=$1 for update", [sessionId]);
      if (!session) throw new ApiError(404, "Sesi opname tidak ditemukan.");
      if (session.status === "approved") throw bad("Sesi sudah di-approve, tidak bisa diubah.");
      const row = await one(
        db,
        `insert into inv_opname_entries (id,session_id,item_id,expected_qty,counted_qty,found_location_id,notes,counted_by,counted_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,now())
         on conflict (session_id,item_id) do update
           set counted_qty=excluded.counted_qty, found_location_id=excluded.found_location_id,
               counted_by=excluded.counted_by, counted_at=now()
         returning *`,
        [p.id && UUID_RE.test(String(p.id)) ? p.id : randomUUID(), sessionId, itemId,
         int(p.expected_qty ?? 0, "Qty diharapkan"),
         p.counted_qty == null ? null : int(p.counted_qty, "Qty hitung"),
         optUuid(p.found_location_id, "Lokasi ditemukan"), optStr(p.notes), actor.id],
      );
      return normalize([row!])[0];
    }
    case "rpc_opname_approve":
    case "opname_approve": return approveOpname(db, actor, p);
    default:
      throw bad("Jenis antrean tidak dikenal/format lama. Hapus entri ini, lalu ulangi aksinya.");
  }
}

/**
 * Kirim satu entri outbox Android. entry_id (id antrean lokal) membuat
 * pengiriman idempoten: retry setelah respons hilang tidak menggandakan
 * stok/pinjaman. Tanpa entry_id tetap jalan (klien lama) tapi tidak idempoten.
 */
export async function pushOutbox(
  runTx: TxRunner, actor: Actor, kind: string, payload: Row, entryId?: string | null,
): Promise<unknown> {
  return runTx(async (db) => {
    if (entryId && UUID_RE.test(entryId)) {
      const done = await one(db, "select result from inv_processed_outbox where id=$1", [entryId]);
      if (done) return done.result;
    }
    const result = await applyOutbox(db, actor, kind, payload);
    if (entryId && UUID_RE.test(entryId)) {
      await db.query(
        "insert into inv_processed_outbox (id,user_id,kind,result) values ($1,$2,$3,$4::jsonb) on conflict (id) do nothing",
        [entryId, actor.id, kind, JSON.stringify(result ?? { ok: true })],
      );
    }
    return result;
  });
}
