import { canManageUser } from "../rules";
import type { Role } from "../types";

/**
 * Matriks akses server — pengganti RLS Supabase lama (migrasi 0002).
 * Neon hanya Postgres: tidak ada RLS per-user dari klien, jadi SEMUA
 * penegakan ada di sini + service.ts. Klien tidak pernah memegang
 * DATABASE_URL; satu-satunya jalan ke data adalah API server ini.
 *
 * Setara policy lama:
 * - viewer : select saja (+ export di sisi web). Mutasi ditolak.
 * - staff  : CRUD operasional (insert/update master, barang, maintenance,
 *            opname hitung, stok/pinjam lewat transaksi atomik).
 *            Hapus keras (DELETE baris) TIDAK boleh — sama seperti RLS lama
 *            (delete hanya admin/owner). Soft-delete barang/lokasi/kategori
 *            adalah update, jadi staff boleh (sama seperti lama).
 * - admin  : staff + approve opname + audit + settings + kelola user
 *            staff/viewer + hapus keras master.
 * - owner  : penuh, termasuk kelola admin/owner + hapus settings.
 * Owner aktif terakhir tidak boleh diturunkan/dinonaktifkan (service.ts,
 * cermin trigger inv_guard_profile_role lama).
 */
export type Action =
  | "read" // semua data operasional
  | "read_audit"
  | "operate" // insert/update operasional + stok/pinjam/opname hitung
  | "approve_opname"
  | "hard_delete" // DELETE baris master (units)
  | "write_settings"
  | "delete_settings"
  | "manage_users"; // gerbang kasar; detail per-target via canManageUser

const MATRIX: Record<Action, Role[]> = {
  read: ["owner", "admin", "staff", "viewer"],
  read_audit: ["owner", "admin"],
  operate: ["owner", "admin", "staff"],
  approve_opname: ["owner", "admin"],
  hard_delete: ["owner", "admin"],
  write_settings: ["owner", "admin"],
  delete_settings: ["owner"],
  manage_users: ["owner", "admin"],
};

export const can = (role: Role, action: Action): boolean =>
  MATRIX[action].includes(role);

export { canManageUser };
