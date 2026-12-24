#!/usr/bin/env node
/**
 * Bootstrap owner inventaris pertama di database Neon kanonis (users +
 * sessions bersama PKL).
 *
 * Pakai (password TIDAK lewat argumen agar tidak masuk riwayat shell):
 *   DATABASE_URL=... OWNER_EMAIL=... OWNER_PASSWORD=... OWNER_NAME=... \
 *     npm run create-owner
 *
 * Transaksional users + inv_profiles:
 * - Email belum ada di users  -> buat users (bcrypt cost 12, sama PKL)
 *   + inv_profiles role owner dalam satu transaksi.
 * - Email sudah punya akun (mis. PKL) tapi belum inv_profiles -> hanya
 *   tambah inv_profiles owner; password akun yang ada TIDAK diubah
 *   (OWNER_PASSWORD diabaikan dan itu dinyatakan di output).
 * - Sudah ada owner aktif -> menolak, kecuali --force (owner tambahan /
 *   promosi inv_profiles yang sudah ada menjadi owner aktif).
 */
import bcrypt from "bcryptjs";
import pg from "pg";

const { DATABASE_URL, OWNER_EMAIL, OWNER_PASSWORD, OWNER_NAME } = process.env;
if (!DATABASE_URL || !OWNER_EMAIL || !OWNER_PASSWORD) {
  console.error("Wajib: DATABASE_URL, OWNER_EMAIL, OWNER_PASSWORD (env). OWNER_NAME opsional.");
  process.exit(2);
}
if (OWNER_PASSWORD.length < 8) {
  console.error("OWNER_PASSWORD minimal 8 karakter.");
  process.exit(2);
}
const force = process.argv.includes("--force");
const email = OWNER_EMAIL.trim().toLowerCase();
const fullName = (OWNER_NAME ?? "").trim();

const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();
try {
  await client.query("BEGIN");
  const { rows: owners } = await client.query(
    "select count(*)::int as n from inv_profiles where role='owner' and is_active",
  );
  if (owners[0].n > 0 && !force) {
    throw new Error(
      "Sudah ada owner aktif. Tambah pengguna lewat menu Pengguna, atau --force untuk owner tambahan.",
    );
  }
  const { rows: existing } = await client.query(
    `select u.id, p.role as inv_role
       from users u left join inv_profiles p on p.id = u.id
      where lower(u.email) = $1 for update of u`,
    [email],
  );
  let userId;
  let note;
  if (!existing[0]) {
    const passwordHash = await bcrypt.hash(OWNER_PASSWORD, 12);
    const { rows } = await client.query(
      `insert into users (email, password_hash, password_algo, must_reset_password)
       values ($1,$2,'bcrypt',false) returning id`,
      [email, passwordHash],
    );
    userId = rows[0].id;
    await client.query(
      "insert into inv_profiles (id, full_name, role, is_active) values ($1,$2,'owner',true)",
      [userId, fullName],
    );
    note = "akun users baru + inv_profiles owner dibuat";
  } else if (!existing[0].inv_role) {
    userId = existing[0].id;
    await client.query(
      "insert into inv_profiles (id, full_name, role, is_active) values ($1,$2,'owner',true)",
      [userId, fullName],
    );
    note = "akun users yang sudah ada diberi inv_profiles owner; password TIDAK diubah (OWNER_PASSWORD diabaikan)";
  } else if (force) {
    userId = existing[0].id;
    await client.query(
      "update inv_profiles set role='owner', is_active=true where id=$1",
      [userId],
    );
    note = "inv_profiles yang sudah ada dipromosikan jadi owner aktif; password TIDAK diubah";
  } else {
    throw new Error(`Email ${email} sudah punya akses inventaris (role ${existing[0].inv_role}).`);
  }
  await client.query("COMMIT");
  console.log(`Owner siap: ${email} (${userId}) — ${note}.`);
} catch (e) {
  await client.query("ROLLBACK").catch(() => null);
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
