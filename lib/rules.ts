import type { Item, Loan, Role } from "./types";

/** Aturan murni bersama UI demo + server. API server penegak akhir (lib/server). */
export const canOperate = (r: Role) => r === "staff" || r === "admin" || r === "owner";
export const canApproveOpname = (r: Role) => r === "admin" || r === "owner";
export const canManageSettings = (r: Role) => r === "admin" || r === "owner";
export const canViewAudit = (r: Role) => r === "admin" || r === "owner";
export const canDeleteMaster = (r: Role) => r === "admin" || r === "owner";

/** Admin hanya kelola staff/viewer; owner semua. Ditegakkan ulang di server. */
export function canManageUser(actor: Role, targetRole: Role, newRole: Role): boolean {
  if (actor === "owner") return true;
  if (actor === "admin")
    return (targetRole === "staff" || targetRole === "viewer") &&
      (newRole === "staff" || newRole === "viewer");
  return false;
}

export function validateStockOut(item: Pick<Item, "item_type" | "current_stock">, qty: number): string | null {
  if (!Number.isInteger(qty) || qty <= 0) return "Qty keluar harus bilangan bulat lebih dari 0.";
  if (item.item_type !== "consumable") return "Stok keluar hanya untuk barang habis pakai.";
  if (qty > item.current_stock) return `Stok tidak cukup: tersedia ${item.current_stock}, diminta ${qty}.`;
  return null;
}
export function validateStockIn(item: Pick<Item, "item_type">, qty: number): string | null {
  if (!Number.isInteger(qty) || qty <= 0) return "Qty masuk harus bilangan bulat lebih dari 0.";
  if (item.item_type !== "consumable") return "Stok masuk hanya untuk barang habis pakai.";
  return null;
}
export function validateCheckout(item: Pick<Item, "item_type" | "status">): string | null {
  if (item.item_type !== "fixed_asset") return "Hanya aset tetap yang bisa dipinjam.";
  if (item.status !== "available") return "Aset tidak tersedia untuk dipinjam.";
  return null;
}

export const isLowStock = (i: Pick<Item, "item_type" | "current_stock" | "min_stock">) =>
  i.item_type === "consumable" && i.current_stock <= i.min_stock;
export const isOverdue = (l: Pick<Loan, "status" | "due_at">, now = new Date()) =>
  l.status === "active" && new Date(l.due_at).getTime() < now.getTime();

export type OpnameDiff = "sesuai" | "kurang" | "lebih" | "belum-dihitung";
export function opnameDiff(expected: number, counted: number | null): OpnameDiff {
  if (counted === null) return "belum-dihitung";
  if (counted === expected) return "sesuai";
  return counted < expected ? "kurang" : "lebih";
}

/** Depresiasi garis lurus: nilai buku saat ini, tidak di bawah nilai residu. */
export function bookValue(item: Pick<Item, "purchase_price" | "salvage_value" | "useful_life_months" | "purchase_date">, now = new Date()): number {
  const price = Number(item.purchase_price) || 0;
  const salvage = Math.min(Number(item.salvage_value) || 0, price);
  if (!item.useful_life_months || !item.purchase_date) return price;
  const start = new Date(item.purchase_date).getTime();
  const months = Math.max(0, (now.getTime() - start) / (1000 * 60 * 60 * 24 * 30.4375));
  const monthly = (price - salvage) / item.useful_life_months;
  return Math.max(salvage, Math.round(price - monthly * Math.min(months, item.useful_life_months)));
}

export const fmtIDR = (n: number) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n || 0);
export const fmtNum = (n: number) => new Intl.NumberFormat("id-ID").format(n || 0);
export const fmtDate = (s: string | null | undefined) =>
  s ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" }).format(new Date(s)) : "-";
export const fmtDateTime = (s: string | null | undefined) =>
  s ? new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(s)) : "-";

/** Path lokasi berjenjang "Gedung / Lantai / Ruang" dari daftar datar. */
export function locationPath(id: string | null, locations: { id: string; parent_id: string | null; name: string }[]): string {
  if (!id) return "-";
  const byId = new Map(locations.map((l) => [l.id, l]));
  const parts: string[] = [];
  let cur = byId.get(id);
  let guard = 0;
  while (cur && guard++ < 12) { parts.unshift(cur.name); cur = cur.parent_id ? byId.get(cur.parent_id) : undefined; }
  return parts.join(" / ") || "-";
}
export function categoryPath(id: string | null, categories: { id: string; parent_id: string | null; name: string }[]): string {
  return locationPath(id, categories);
}
/** ID turunan (termasuk diri) untuk filter berjenjang. */
export function descendantIds(rootId: string, rows: { id: string; parent_id: string | null }[]): Set<string> {
  const out = new Set<string>([rootId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const r of rows) if (r.parent_id && out.has(r.parent_id) && !out.has(r.id)) { out.add(r.id); grew = true; }
  }
  return out;
}
export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
