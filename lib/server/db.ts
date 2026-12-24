import { Pool, type PoolClient } from "pg";

/** Error API dengan status HTTP; pesan aman ditampilkan ke pengguna. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Antarmuka query minimal — dipenuhi pg Pool/PoolClient dan harness mock. */
export interface Queryable {
  query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

export type TxRunner = <T>(fn: (db: Queryable) => Promise<T>) => Promise<T>;

/**
 * Mode Neon hanya bila DATABASE_URL terisi (server-only, jangan pernah
 * NEXT_PUBLIC_). Kosong = Mode Demo Lokal berlabel, sama seperti dulu.
 */
export const dbConfigured = Boolean(process.env.DATABASE_URL?.trim());

let pool: Pool | null = null;
export function getPool(): Pool {
  if (!dbConfigured)
    throw new ApiError(503, "DATABASE_URL belum diisi di server (mode demo).");
  pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    // Neon serverless: pool kecil; URI Neon membawa sslmode=require.
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  return pool;
}

/** Jalankan fn dalam satu transaksi SQL (BEGIN/COMMIT, rollback saat error). */
export const withTx: TxRunner = async (fn) => {
  const client: PoolClient = await getPool().connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client as unknown as Queryable);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* koneksi sudah putus */
    }
    throw e;
  } finally {
    client.release();
  }
};

/** Query non-transaksi (baca / satu statement atomik). */
export const db = (): Queryable => getPool() as unknown as Queryable;

/** Petakan error Postgres yang dikenal ke pesan pengguna yang jujur. */
export function pgError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const err = e as { code?: string; message?: string; constraint?: string };
  switch (err.code) {
    case "23505":
      return new ApiError(409, "Data duplikat: kode/email/nomor seri itu sudah dipakai.");
    case "23503":
      return new ApiError(409, "Data masih dirujuk data lain, tidak bisa dihapus/diubah begitu.");
    case "23514":
      return new ApiError(422, "Nilai tidak memenuhi aturan data (cek qty, tanggal, dan pilihan).");
    case "22P02":
      return new ApiError(422, "Format id/nilai tidak valid.");
    default:
      console.error("[inventaris] error database:", err.message ?? e);
      return new ApiError(500, "Terjadi kesalahan di server. Coba lagi; bila berulang, hubungi admin.");
  }
}
