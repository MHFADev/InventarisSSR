import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import bcrypt from "bcryptjs";
import { ApiError, type Queryable } from "./db";
import type { Role } from "../types";

/**
 * Auth bersama PKL + Inventaris di satu database Neon kanonis:
 * - Identitas (email + password_hash) HANYA di tabel `users` bersama.
 *   Akses inventaris = baris `inv_profiles` (id FK users.id, role +
 *   is_active inventaris). Tanpa inv_profiles, login inventaris ditolak
 *   walau akun PKL-nya valid.
 * - Password bcrypt (bcryptjs pin exact, cost 12 — sama persis PKL, jadi
 *   akun yang dibuat salah satu aplikasi bisa login di aplikasi lain).
 *   Hash scrypt lama tetap diverifikasi (migrasi), tapi hash baru selalu
 *   bcrypt.
 * - Sesi opaque token di tabel `sessions` bersama; yang disimpan hanya
 *   SHA-256 token. app='inventaris' selalu eksplisit (skema tanpa
 *   default) dan selalu difilter saat validasi; logout/revoke =
 *   update revoked_at, bukan delete (sama seperti PKL). Web memakai
 *   cookie httpOnly; Android token yang sama sebagai Bearer.
 */
const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number },
) => Promise<Buffer>;

export const SESSION_COOKIE = "inv_session";
export const SESSION_DAYS = 7;
export const SESSION_APP = "inventaris";
const BCRYPT_COST = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

export async function verifyPassword(
  password: string,
  stored: string | null | undefined,
): Promise<boolean> {
  // password_hash NULL = akun Google-only / belum reset: tidak pernah lolos
  // login password, tapi tetap jalankan bcrypt dummy penyeimbang waktu.
  if (!stored) {
    await bcrypt.compare(password, DUMMY_BCRYPT).catch(() => false);
    return false;
  }
  if (stored.startsWith("scrypt$")) return verifyScrypt(password, stored);
  try {
    return await bcrypt.compare(password, stored);
  } catch {
    return false;
  }
}

async function verifyScrypt(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6) return false;
  const [, n, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, "base64");
  if (expected.length === 0) return false;
  try {
    const actual = await scryptAsync(password, Buffer.from(saltB64, "base64"), expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

// Hash bcrypt valid untuk password acak; hanya penyeimbang waktu login
// (email tak dikenal / password_hash NULL tidak bocor lewat timing).
const DUMMY_BCRYPT =
  "$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv";

export const newSessionToken = (): string => randomBytes(32).toString("base64url");
export const tokenHash = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

export interface Actor {
  id: string;
  email: string;
  full_name: string;
  role: Role;
}

async function insertSession(db: Queryable, userId: string, token: string): Promise<void> {
  // app wajib eksplisit (tanpa default di skema kanonis).
  await db.query(
    `insert into sessions (user_id, app, token_hash, expires_at)
     values ($1, $2, $3, now() + ($4 || ' days')::interval)`,
    [userId, SESSION_APP, tokenHash(token), String(SESSION_DAYS)],
  );
}

/**
 * Token app sekali pakai (login Google dari APK via Custom Tab):
 * sesi berumur 2 menit di tabel sessions yang sama (tanpa skema baru),
 * terikat user yang sudah login di web. Ditukar app jadi sesi normal
 * 7 hari; penukaran mencabut token ini secara atomik (sekali pakai).
 */
export const APP_TOKEN_SECONDS = 120;
export async function createAppToken(db: Queryable, actor: Actor): Promise<string> {
  const token = newSessionToken();
  await db.query(
    `insert into sessions (user_id, app, token_hash, expires_at)
     values ($1, $2, $3, now() + ($4 || ' seconds')::interval)`,
    [actor.id, SESSION_APP, tokenHash(token), String(APP_TOKEN_SECONDS)],
  );
  return token;
}

export async function exchangeAppToken(
  db: Queryable, token: string,
): Promise<{ actor: Actor; token: string }> {
  if (!token) throw new ApiError(401, "Token aplikasi kosong. Ulangi login Google dari aplikasi.");
  // Cabut atomik: hanya penukar pertama yang dapat barisnya.
  const { rows } = await db.query(
    `update sessions set revoked_at = now()
      where token_hash = $1 and app = $2 and revoked_at is null
        and expires_at > now()
        and extract(epoch from expires_at) - extract(epoch from created_at) <= $3::int
      returning user_id`,
    [tokenHash(token), SESSION_APP, APP_TOKEN_SECONDS + 5],
  );
  const userId = rows[0]?.user_id;
  if (!userId) throw new ApiError(401, "Token aplikasi tidak valid atau sudah dipakai/kadaluarsa. Ulangi login Google dari aplikasi.");
  const { rows: prof } = await db.query(
    `select u.id, u.email, p.full_name, p.role
       from users u join inv_profiles p on p.id = u.id
      where u.id = $1 and u.is_active and p.is_active`,
    [userId],
  );
  const row = prof[0];
  if (!row) throw new ApiError(403, "Akses inventaris akun ini nonaktif. Hubungi admin inventaris.");
  const sessionToken = newSessionToken();
  await insertSession(db, String(row.id), sessionToken);
  return {
    actor: {
      id: String(row.id), email: String(row.email),
      full_name: String(row.full_name || row.email), role: row.role as Role,
    },
    token: sessionToken,
  };
}

/**
 * Jejak login + lockout kanonis (sama PKL): login_attempts selalu dicatat,
 * gagal beruntun mengunci users.locked_until, sukses mereset hitungan dan
 * mengisi last_login_at. Kegagalan pencatatan tidak mengubah keputusan login.
 */
export const MAX_FAILED_LOGINS = 10;
export const LOCKOUT_MS = 15 * 60 * 1000;
async function recordLoginAttempt(
  db: Queryable, email: string, userId: string | null,
  success: boolean, alreadyLocked: boolean,
): Promise<void> {
  try {
    await db.query(
      "insert into login_attempts (email, user_id, success) values ($1,$2,$3)",
      [email, userId, success],
    );
    if (!userId) return;
    if (success) {
      await db.query(
        `update users set failed_login_count = 0, locked_until = null,
                last_login_at = now() where id = $1`,
        [userId],
      );
    } else if (!alreadyLocked) {
      await db.query(
        `update users set failed_login_count = failed_login_count + 1,
                locked_until = case
                  when failed_login_count + 1 >= $2
                  then now() + ($3::int * interval '1 millisecond')
                  else locked_until end
          where id = $1`,
        [userId, MAX_FAILED_LOGINS, LOCKOUT_MS],
      );
    }
  } catch { /* pencatatan gagal tidak mengubah keputusan login */ }
}

export async function login(
  db: Queryable,
  email: string,
  password: string,
): Promise<{ actor: Actor; token: string }> {
  const clean = email.trim().toLowerCase();
  // 1) Identitas dari users bersama; 2) akses inventaris dari inv_profiles.
  const { rows } = await db.query(
    `select u.id, u.email, u.password_hash, u.is_active as user_is_active,
            u.locked_until,
            p.id as inv_id, p.full_name, p.role, p.is_active as inv_is_active
       from users u
       left join inv_profiles p on p.id = u.id
      where lower(u.email) = $1`,
    [clean],
  );
  const row = rows[0];
  const locked = !!row?.locked_until &&
    new Date(row.locked_until as string).getTime() > Date.now();
  const ok = await verifyPassword(password, row ? (row.password_hash as string | null) : null);
  const valid = !!row && ok && !locked && row.user_is_active !== false;
  await recordLoginAttempt(db, clean, row ? String(row.id) : null, valid, locked);
  if (!valid) throw new ApiError(401, "Email atau kata sandi salah.");
  if (!row.inv_id)
    throw new ApiError(
      403,
      "Akun ini belum diberi akses inventaris. Hubungi admin inventaris.",
    );
  if (!row.inv_is_active)
    throw new ApiError(403, "Akses inventaris akun ini nonaktif. Hubungi admin inventaris.");
  const token = newSessionToken();
  await insertSession(db, String(row.id), token);
  return {
    actor: {
      id: String(row.id),
      email: String(row.email),
      full_name: String(row.full_name || row.email),
      role: row.role as Role,
    },
    token,
  };
}


/**
 * Login Google: HANYA email/sub yang sudah punya inv_profiles aktif
 * yang boleh masuk. Tidak pernah membuat users/inv_profiles baru —
 * akun PKL tanpa akses inventaris ditolak 403. Sub yang belum
 * tertaut tapi email cocok users+inv_profiles ditautkan ke
 * oauth_accounts (relink, akun tidak digandakan).
 */
export async function loginWithGoogle(
  db: Queryable,
  identity: { sub: string; email: string },
): Promise<{ actor: Actor; token: string }> {
  const email = identity.email.trim().toLowerCase();
  const { rows } = await db.query(
    `select u.id, u.email, u.is_active as user_is_active, u.locked_until,
            p.id as inv_id, p.full_name, p.role, p.is_active as inv_is_active,
            o.user_id as oauth_user_id
       from users u
       left join inv_profiles p on p.id = u.id
       left join oauth_accounts o
         on o.provider = 'google' and o.provider_subject = $2
      where lower(u.email) = $1 or o.user_id = u.id
      order by (o.user_id = u.id) desc
      limit 1`,
    [email, identity.sub],
  );
  const row = rows[0];
  const locked = !!row?.locked_until &&
    new Date(row.locked_until as string).getTime() > Date.now();
  const valid = !!row && !locked && row.user_is_active !== false;
  await recordLoginAttempt(db, email, row ? String(row.id) : null, valid && !!row?.inv_id, locked);
  if (!row)
    throw new ApiError(403, "Akun Google ini belum diberi akses inventaris. Hubungi admin inventaris.");
  if (!valid) throw new ApiError(401, "Akun ini terkunci atau nonaktif. Hubungi admin inventaris.");
  if (!row.inv_id)
    throw new ApiError(403, "Akun ini belum diberi akses inventaris. Hubungi admin inventaris.");
  if (!row.inv_is_active)
    throw new ApiError(403, "Akses inventaris akun ini nonaktif. Hubungi admin inventaris.");
  // Relink sub ke user yang sama; konflik sub milik user lain ditolak DB.
  await db.query(
    `insert into oauth_accounts (user_id, provider, provider_subject, email, last_login_at)
     values ($1, 'google', $2, $3, now())
     on conflict (provider, provider_subject)
     do update set last_login_at = now(), email = excluded.email
     where oauth_accounts.user_id = excluded.user_id`,
    [row.id, identity.sub, email],
  );
  const token = newSessionToken();
  await insertSession(db, String(row.id), token);
  return {
    actor: {
      id: String(row.id), email: String(row.email),
      full_name: String(row.full_name || row.email), role: row.role as Role,
    },
    token,
  };
}

export async function actorFromToken(db: Queryable, token: string | null): Promise<Actor | null> {
  if (!token) return null;
  const { rows } = await db.query(
    `select u.id, u.email, p.full_name, p.role
       from sessions s
       join users u on u.id = s.user_id
       join inv_profiles p on p.id = s.user_id
      where s.token_hash = $1 and s.app = $2
        and s.revoked_at is null and s.expires_at > now()
        and u.is_active and p.is_active`,
    [tokenHash(token), SESSION_APP],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    email: String(row.email),
    full_name: String(row.full_name || row.email),
    role: row.role as Role,
  };
}

/** Logout: cabut sesi ini saja (revoked_at, bukan delete — sama PKL). */
export async function logout(db: Queryable, token: string | null): Promise<void> {
  if (!token) return;
  await db.query(
    `update sessions set revoked_at = now()
      where token_hash = $1 and app = $2 and revoked_at is null`,
    [tokenHash(token), SESSION_APP],
  );
}

/**
 * Cabut sesi user (revoked_at, bukan delete). scope 'inventaris' (default)
 * hanya sesi inventaris — untuk nonaktifkan akses inventaris, sesi PKL
 * orangnya tidak ikut mati. scope 'all' untuk ganti/reset password:
 * password-nya bersama, jadi semua sesi (PKL + inventaris) dicabut.
 */
export async function revokeSessions(
  db: Queryable,
  userId: string,
  scope: "inventaris" | "all" = "inventaris",
): Promise<void> {
  if (scope === "inventaris") {
    await db.query(
      `update sessions set revoked_at = now()
        where user_id = $1 and app = $2 and revoked_at is null`,
      [userId, SESSION_APP],
    );
  } else {
    await db.query(
      `update sessions set revoked_at = now()
        where user_id = $1 and revoked_at is null`,
      [userId],
    );
  }
}

/** Cabut semua sesi user kecuali token yang sedang dipakai (ganti password sendiri). */
export async function revokeOtherSessions(
  db: Queryable,
  userId: string,
  keepToken: string | null,
): Promise<void> {
  if (keepToken) {
    await db.query(
      `update sessions set revoked_at = now()
        where user_id = $1 and token_hash <> $2 and revoked_at is null`,
      [userId, tokenHash(keepToken)],
    );
  } else {
    await revokeSessions(db, userId, "all");
  }
}

export function tokenFromRequest(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (auth?.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim() || null;
  const cookie = req.headers.get("cookie") ?? "";
  for (const part of cookie.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === SESSION_COOKIE) return decodeURIComponent(rest.join("=")) || null;
  }
  return null;
}

export function sessionCookie(token: string, maxAgeSeconds = SESSION_DAYS * 86400): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure}`;
}
export const clearSessionCookie = (): string => sessionCookie("", 0);

export function validatePassword(password: unknown): string {
  if (typeof password !== "string" || password.length < 8)
    throw new ApiError(422, "Kata sandi minimal 8 karakter.");
  if (password.length > 200) throw new ApiError(422, "Kata sandi terlalu panjang.");
  return password;
}
