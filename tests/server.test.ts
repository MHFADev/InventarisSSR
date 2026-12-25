import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DataType, newDb } from "pg-mem";
import { beforeAll, describe, expect, it } from "vitest";
import { can } from "../lib/server/access";
import { actorFromToken, createAppToken, exchangeAppToken, hashPassword, login, loginWithGoogle, tokenHash, verifyPassword, type Actor } from "../lib/server/auth";
import type { Queryable, TxRunner } from "../lib/server/db";
import {
  addProfileAccess, approveOpname, createOpname, dispatchMutation, fetchAll,
  loanCheckin, loanCheckout, pushOutbox, resetProfilePassword, saveItem,
  saveMaster, stockIn, stockOut, stockTransfer, updateOpnameEntry,
  updateProfileRole,
} from "../lib/server/service";

/**
 * Harness alur inti di atas Postgres mock (pg-mem): skema tabel diambil dari
 * migrasi Neon asli. Bagian trigger plpgsql (updated_at/append-only/owner
 * terakhir) tidak bisa dijalankan pg-mem dan TIDAK teruji di sini — wajib
 * dicek sekali di Neon asli sebelum produksi.
 */
let db: Queryable;
let runTx: TxRunner;
let owner: Actor, admin: Actor, staff: Actor, viewer: Actor;
let locationId: string, location2Id: string, consumableId: string, assetId: string;

beforeAll(async () => {
  const mem = newDb();
  mem.public.registerFunction({
    name: "gen_random_uuid", returns: "uuid" as never,
    implementation: () => randomUUID(), impure: true,
  });
  // Fungsi bawaan Postgres di check kanonis users/oauth yang pg-mem
  // belum punya (di Neon asli keduanya core).
  mem.public.registerFunction({
    name: "btrim", args: ["text" as never], returns: "text" as never,
    implementation: (v: string) => v?.trim(),
  });
  mem.public.registerFunction({
    name: "length", args: ["text" as never], returns: "int" as never,
    implementation: (v: string) => v?.length ?? null,
  });
  mem.public.registerFunction({
    name: "strpos", args: ["text" as never, "text" as never],
    returns: "int" as never,
    implementation: (str: string, sub: string) =>
      str == null || sub == null ? null : str.indexOf(sub) + 1,
  });
  mem.public.registerOperator({
    operator: "~" as never, left: DataType.text, right: DataType.text,
    returns: DataType.bool,
    implementation: (v: string, re: string) =>
      v == null || re == null ? null : new RegExp(re).test(v),
  });
  // position('@' in email) sintaks Postgres asli yang pg-mem salah parse;
  // di harness diganti strpos setara. File SQL-nya sendiri tidak diubah.
  const sql = readFileSync(join(process.cwd(), "..", "neon", "0001_inventaris_neon.sql"), "utf8")
    .replaceAll("position('@' in email)", "strpos(email, '@')");
  mem.public.none(sql.slice(0, sql.indexOf("-- updated_at otomatis")));
  const { Pool } = mem.adapters.createPg();
  const pool = new Pool();
  db = pool as unknown as Queryable;
  runTx = async (fn) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const out = await fn(client as unknown as Queryable);
      await client.query("COMMIT");
      return out;
    } catch (e) {
      await client.query("ROLLBACK").catch(() => null);
      throw e;
    } finally {
      client.release();
    }
  };

  // Bootstrap owner kanonis: users (identitas) + inv_profiles (akses).
  const { rows } = await db.query(
    `insert into users (email, password_hash, password_algo, must_reset_password)
     values ('owner@ssr.test',$1,'bcrypt',false) returning id`,
    [await hashPassword("owner-password")],
  );
  await db.query(
    "insert into inv_profiles (id, full_name, role) values ($1,'Owner','owner')",
    [rows[0].id],
  );
  owner = { id: String(rows[0].id), email: "owner@ssr.test", full_name: "Owner", role: "owner" };
  const mk = async (email: string, role: Actor["role"]) => {
    const p = await runTx((tx) =>
      addProfileAccess(tx, owner, { email, role, full_name: email, password: "password-123" }));
    return { id: String(p.id), email, full_name: email, role };
  };
  admin = await mk("admin@ssr.test", "admin");
  staff = await mk("staff@ssr.test", "staff");
  viewer = await mk("viewer@ssr.test", "viewer");

  const loc = await runTx((tx) => saveMaster(tx, staff, "inv_locations", { code: "GDG", name: "Gudang" }));
  const loc2 = await runTx((tx) => saveMaster(tx, staff, "inv_locations", { code: "LAB", name: "Lab" }));
  locationId = String(loc.id); location2Id = String(loc2.id);
  const unit = await runTx((tx) => saveMaster(tx, staff, "inv_units", { code: "pcs", name: "Pcs" }));
  const kertas = await runTx((tx) => saveItem(tx, staff, {
    item_type: "consumable", code: "ATK-1", name: "Kertas", location_id: locationId,
    unit_id: unit.id, min_stock: 2, current_stock: 10, purchase_price: 50000,
  }));
  consumableId = String(kertas.id);
  const laptop = await runTx((tx) => saveItem(tx, staff, {
    item_type: "fixed_asset", code: "IT-1", name: "Laptop", location_id: locationId, unit_id: unit.id,
  }));
  assetId = String(laptop.id);
});

describe("matriks akses (pengganti RLS)", () => {
  it("viewer hanya baca; staff operasi; admin approve/audit/settings; owner penuh", () => {
    expect(can("viewer", "read")).toBe(true);
    expect(can("viewer", "operate")).toBe(false);
    expect(can("staff", "operate")).toBe(true);
    expect(can("staff", "approve_opname")).toBe(false);
    expect(can("staff", "read_audit")).toBe(false);
    expect(can("staff", "hard_delete")).toBe(false);
    expect(can("admin", "approve_opname")).toBe(true);
    expect(can("admin", "write_settings")).toBe(true);
    expect(can("admin", "delete_settings")).toBe(false);
    expect(can("owner", "delete_settings")).toBe(true);
  });
  it("viewer ditolak mutasi di service, bukan cuma UI", async () => {
    await expect(runTx((tx) => stockIn(tx, viewer, { item_id: consumableId, qty: 1 })))
      .rejects.toThrow(/tidak mengizinkan/);
  });
  it("admin tidak bisa membuat admin/owner; staff tidak bisa kelola user", async () => {
    await expect(runTx((tx) => addProfileAccess(tx, admin,
      { email: "x@ssr.test", role: "admin", password: "password-123" })))
      .rejects.toThrow(/staff\/viewer/);
    await expect(runTx((tx) => updateProfileRole(tx, staff,
      { profile_id: viewer.id, role: "staff", is_active: true })))
      .rejects.toThrow(/tidak mengizinkan/);
  });
  it("owner aktif terakhir tidak bisa diturunkan", async () => {
    await expect(runTx((tx) => updateProfileRole(tx, owner,
      { profile_id: owner.id, role: "admin", is_active: true })))
      .rejects.toThrow(/terakhir/);
  });
});

describe("auth bersama users+sessions kanonis", () => {
  it("hash baru bcrypt (sama PKL); hash scrypt lama tetap terverifikasi", async () => {
    const h = await hashPassword("rahasia-123");
    expect(h.startsWith("$2")).toBe(true);
    expect(await verifyPassword("rahasia-123", h)).toBe(true);
    expect(await verifyPassword("salah", h)).toBe(false);
    expect(await verifyPassword("rahasia-123", null)).toBe(false);
    const { scryptSync, randomBytes } = await import("node:crypto");
    const salt = randomBytes(16);
    const legacy = ["scrypt", 16384, 8, 1, salt.toString("base64"),
      scryptSync("rahasia-123", salt, 64, { N: 16384, r: 8, p: 1 }).toString("base64")].join("$");
    expect(await verifyPassword("rahasia-123", legacy)).toBe(true);
    expect(await verifyPassword("salah", legacy)).toBe(false);
  });
  it("login -> sesi app='inventaris' -> actor; password salah ditolak", async () => {
    const { actor, token } = await login(db, "staff@ssr.test", "password-123");
    expect(actor.role).toBe("staff");
    expect(actor.email).toBe("staff@ssr.test");
    expect((await actorFromToken(db, token))?.id).toBe(staff.id);
    const { rows } = await db.query(
      "select app from sessions where token_hash=$1", [tokenHash(token)]);
    expect(rows[0].app).toBe("inventaris");
    expect(await actorFromToken(db, "token-ngawur")).toBeNull();
    await expect(login(db, "staff@ssr.test", "salah")).rejects.toThrow(/salah/);
    await expect(login(db, "tidak-ada@ssr.test", "password-123")).rejects.toThrow(/salah/);
  });
  it("akun PKL saja (users tanpa inv_profiles) ditolak login inventaris", async () => {
    await db.query(
      `insert into users (email, password_hash, password_algo, must_reset_password)
       values ('pkl-saja@ssr.test',$1,'bcrypt',false)`,
      [await hashPassword("password-pkl")],
    );
    await expect(login(db, "pkl-saja@ssr.test", "password-pkl"))
      .rejects.toThrow(/belum diberi akses inventaris/);
  });
  it("beri akses ke akun PKL yang ada: tanpa password, password lama tidak ditimpa", async () => {
    const granted = await runTx((tx) => addProfileAccess(tx, owner,
      { email: "pkl-saja@ssr.test", role: "viewer", full_name: "Siswa PKL" }));
    expect(granted.existing_account).toBe(true);
    expect(granted.email).toBe("pkl-saja@ssr.test");
    const { actor } = await login(db, "pkl-saja@ssr.test", "password-pkl");
    expect(actor.role).toBe("viewer");
    await expect(runTx((tx) => addProfileAccess(tx, owner,
      { email: "pkl-saja@ssr.test", role: "staff", password: "password-123" })))
      .rejects.toThrow(/sudah punya akses/);
    // Akun baru tanpa password ditolak dan tidak meninggalkan baris users yatim.
    await expect(runTx((tx) => addProfileAccess(tx, owner,
      { email: "baru@ssr.test", role: "staff" }))).rejects.toThrow(/minimal 8/);
    const { rows } = await db.query("select id from users where email='baru@ssr.test'");
    expect(rows).toEqual([]);
  });
  it("sesi app='pkl' tidak diterima sebagai sesi inventaris", async () => {
    const pklToken = "token-sesi-pkl-untuk-tes";
    await db.query(
      `insert into sessions (user_id, token_hash, app, expires_at)
       values ($1,$2,'pkl', now() + interval '1 day')`,
      [staff.id, tokenHash(pklToken)],
    );
    expect(await actorFromToken(db, pklToken)).toBeNull();
  });
  it("reset password menulis users + mencabut SEMUA sesi (PKL + inventaris)", async () => {
    const { token } = await login(db, "viewer@ssr.test", "password-123");
    await runTx((tx) => resetProfilePassword(tx, owner,
      { profile_id: viewer.id, password: "password-baru-123" }));
    expect(await actorFromToken(db, token)).toBeNull();
    // Revoke = revoked_at, bukan delete: baris tetap, tidak ada yang aktif.
    const { rows } = await db.query(
      `select count(*)::int as total,
              coalesce(sum(case when revoked_at is null then 1 else 0 end),0)::int as aktif
         from sessions where user_id=$1`, [viewer.id]);
    expect(rows[0].total).toBeGreaterThan(0);
    expect(rows[0].aktif).toBe(0);
    await expect(login(db, "viewer@ssr.test", "password-123")).rejects.toThrow(/salah/);
    const relogin = await login(db, "viewer@ssr.test", "password-baru-123");
    expect(relogin.actor.id).toBe(viewer.id);
  });
  it("fetchAll: email profil dari users, role dari inv_profiles", async () => {
    const data = await fetchAll(db, owner);
    const staffProfile = data.profiles.find((x) => x.id === staff.id)!;
    expect(staffProfile.email).toBe("staff@ssr.test");
    expect(staffProfile.role).toBe("staff");
    expect(data.profiles.some((x) => x.email === "pkl-saja@ssr.test")).toBe(true);
  });
});

describe("transaksi stok atomik", () => {
  it("stok awal tercatat movement; in/out FEFO; out melebihi stok ditolak utuh", async () => {
    await runTx((tx) => stockIn(tx, staff, {
      item_id: consumableId, qty: 5, batch_code: "B-EXP", expiry_date: "2027-01-01",
    }));
    await runTx((tx) => stockIn(tx, staff, {
      item_id: consumableId, qty: 5, batch_code: "A-EXP", expiry_date: "2026-06-01",
    }));
    await runTx((tx) => stockOut(tx, staff, { item_id: consumableId, qty: 7 }));
    const data = await fetchAll(db, staff);
    const item = data.items.find((i) => i.id === consumableId)!;
    expect(item.current_stock).toBe(13); // 10 awal + 5 + 5 - 7
    const batches = Object.fromEntries(data.batches.map((b) => [b.batch_code, b.qty_cached]));
    expect(batches["A-EXP"]).toBe(0); // FEFO: kedaluwarsa terdekat habis dulu
    expect(batches["B-EXP"]).toBe(3);
    await expect(runTx((tx) => stockOut(tx, staff, { item_id: consumableId, qty: 999 })))
      .rejects.toThrow(/tidak cukup/);
    const after = await fetchAll(db, staff);
    expect(after.items.find((i) => i.id === consumableId)!.current_stock).toBe(13);
  });
  it("edit barang tidak bisa menulis current_stock langsung", async () => {
    await runTx((tx) => saveItem(tx, staff, { id: consumableId, name: "Kertas A4", current_stock: 9999 }));
    const data = await fetchAll(db, staff);
    expect(data.items.find((i) => i.id === consumableId)!.current_stock).toBe(13);
  });
  it("transfer memindah barang + batch dan mencatat movement", async () => {
    await runTx((tx) => stockTransfer(tx, staff, { item_id: consumableId, to_location_id: location2Id }));
    const data = await fetchAll(db, admin);
    expect(data.items.find((i) => i.id === consumableId)!.location_id).toBe(location2Id);
    expect(data.movements.some((m) => m.movement_type === "transfer")).toBe(true);
    expect(data.audit.length).toBeGreaterThan(0); // admin boleh baca audit
    const staffData = await fetchAll(db, staff);
    expect(staffData.audit).toEqual([]); // staff tidak
  });
});

describe("pinjam/kembali + opname", () => {
  it("checkout aset tersedia, checkout kedua ditolak, checkin rusak -> maintenance", async () => {
    const loan = await runTx((tx) => loanCheckout(tx, staff, {
      item_id: assetId, borrower_name: "Peminjam", due_at: new Date(Date.now() + 86400e3).toISOString(),
    }));
    await expect(runTx((tx) => loanCheckout(tx, staff, {
      item_id: assetId, borrower_name: "Lain", due_at: new Date(Date.now() + 86400e3).toISOString(),
    }))).rejects.toThrow(/tidak tersedia/);
    await runTx((tx) => loanCheckin(tx, staff, { loan_id: loan.id, checkin_condition: "minor_damage" }));
    const data = await fetchAll(db, staff);
    const item = data.items.find((i) => i.id === assetId)!;
    expect(item.status).toBe("maintenance");
    expect(data.loans.find((l) => l.id === loan.id)!.status).toBe("returned");
  });
  it("opname: staff hitung, staff approve ditolak, admin approve menyesuaikan stok", async () => {
    const session = await runTx((tx) => createOpname(tx, staff, { title: "Opname Lab", location_id: location2Id }));
    const data = await fetchAll(db, staff);
    const entry = data.opnameEntries.find((e) => e.session_id === session.id && e.item_id === consumableId)!;
    expect(entry.expected_qty).toBe(13);
    await runTx((tx) => updateOpnameEntry(tx, staff, { entry_id: entry.id, counted_qty: 11 }));
    await expect(runTx((tx) => approveOpname(tx, staff, { session_id: session.id })))
      .rejects.toThrow(/tidak mengizinkan/);
    await runTx((tx) => approveOpname(tx, admin, { session_id: session.id }));
    const after = await fetchAll(db, admin);
    expect(after.items.find((i) => i.id === consumableId)!.current_stock).toBe(11);
    expect(after.movements.some((m) => m.movement_type === "adjust" && m.qty_delta === -2)).toBe(true);
    await expect(runTx((tx) => approveOpname(tx, admin, { session_id: session.id })))
      .rejects.toThrow(/sudah di-approve/);
  });
});

describe("outbox Android idempoten", () => {
  it("entry yang sama dikirim dua kali hanya diterapkan sekali (payload p_ lama diterima)", async () => {
    const entryId = randomUUID();
    const payload = { p_item_id: consumableId, p_qty: 4, p_notes: "dari antrean" };
    await pushOutbox(runTx, staff, "rpc_stock_in", payload, entryId);
    await pushOutbox(runTx, staff, "rpc_stock_in", payload, entryId);
    const data = await fetchAll(db, staff);
    expect(data.items.find((i) => i.id === consumableId)!.current_stock).toBe(15); // 11 + 4 sekali
  });
  it("dispatch mutasi web menolak aksi tak dikenal", async () => {
    await expect(dispatchMutation(runTx, owner, "ngawur", {})).rejects.toThrow(/tidak dikenal/);
  });
});

describe("kontrak kanonis final sessions/users", () => {
  it("insert sesi tanpa app ditolak (tanpa default); logout = revoked_at", async () => {
    const { logout } = await import("../lib/server/auth");
    await expect(db.query(
      `insert into sessions (user_id, token_hash, expires_at)
       values ($1,$2, now() + interval '1 day')`,
      [staff.id, tokenHash("tanpa-app")],
    )).rejects.toThrow();
    const { token } = await login(db, "staff@ssr.test", "password-123");
    expect((await actorFromToken(db, token))?.id).toBe(staff.id);
    await logout(db, token);
    expect(await actorFromToken(db, token)).toBeNull();
    const { rows } = await db.query(
      "select revoked_at from sessions where token_hash=$1", [tokenHash(token)]);
    expect(rows).toHaveLength(1); // baris tidak dihapus
    expect(rows[0].revoked_at).not.toBeNull();
  });
  it("login mencatat login_attempts + last_login_at; users tanpa full_name", async () => {
    const before = await db.query(
      "select count(*)::int as n from login_attempts where email='staff@ssr.test' and success");
    await login(db, "staff@ssr.test", "password-123");
    const after = await db.query(
      "select count(*)::int as n from login_attempts where email='staff@ssr.test' and success");
    expect(Number(after.rows[0].n)).toBeGreaterThan(Number(before.rows[0].n));
    const { rows } = await db.query(
      "select last_login_at, failed_login_count from users where id=$1", [staff.id]);
    expect(rows[0].last_login_at).not.toBeNull();
    expect(Number(rows[0].failed_login_count)).toBe(0);
    await expect(db.query("select full_name from users limit 1")).rejects.toThrow();
    await expect(db.query("select email from inv_profiles limit 1")).rejects.toThrow();
  });
});

describe("login Google (hanya inv_profiles)", () => {
  it("owner ber-inv_profiles masuk + relink oauth; tanpa akses ditolak tanpa buat akun", async () => {
    const { actor, token } = await loginWithGoogle(db, { sub: "g-owner", email: "owner@ssr.test" });
    expect(actor.role).toBe("owner");
    expect((await actorFromToken(db, token))?.email).toBe("owner@ssr.test");
    // login kedua via sub tertaut tetap jalan
    const again = await loginWithGoogle(db, { sub: "g-owner", email: "owner@ssr.test" });
    expect(again.actor.id).toBe(actor.id);
    // email asing: ditolak, users tidak bertambah
    const before = (await db.query("select count(*)::int n from users")).rows[0].n;
    await expect(loginWithGoogle(db, { sub: "g-asing", email: "asing@gmail.com" }))
      .rejects.toThrow(/belum diberi akses inventaris/);
    expect((await db.query("select count(*)::int n from users")).rows[0].n).toBe(before);
  });
});

describe("token app sekali pakai (login Google APK)", () => {
  it("tukar jadi sesi normal, token sama tidak bisa dipakai dua kali, sesi web biasa tidak bisa ditukar", async () => {
    const { actor, token: webToken } = await loginWithGoogle(db, { sub: "g-owner", email: "owner@ssr.test" });
    const appToken = await createAppToken(db, actor);
    const exchanged = await exchangeAppToken(db, appToken);
    expect(exchanged.actor.email).toBe("owner@ssr.test");
    expect((await actorFromToken(db, exchanged.token))?.id).toBe(actor.id);
    await expect(exchangeAppToken(db, appToken)).rejects.toThrow(/tidak valid atau sudah dipakai/);
    await expect(exchangeAppToken(db, webToken)).rejects.toThrow(/tidak valid atau sudah dipakai/);
    await expect(exchangeAppToken(db, "ngawur")).rejects.toThrow(/tidak valid/);
  });
});
