import { describe, expect, it } from "vitest";
import {
  bookValue, canManageUser, canOperate, descendantIds, isLowStock, isOverdue,
  locationPath, opnameDiff, validateCheckout, validateStockIn, validateStockOut,
} from "../lib/rules";

describe("role gating", () => {
  it("viewer tidak boleh mutasi operasional", () => {
    expect(canOperate("viewer")).toBe(false);
    expect(canOperate("staff")).toBe(true);
    expect(canOperate("admin")).toBe(true);
    expect(canOperate("owner")).toBe(true);
  });
  it("admin hanya kelola staff/viewer, owner semua", () => {
    expect(canManageUser("admin", "staff", "viewer")).toBe(true);
    expect(canManageUser("admin", "viewer", "staff")).toBe(true);
    expect(canManageUser("admin", "staff", "admin")).toBe(false);
    expect(canManageUser("admin", "admin", "staff")).toBe(false);
    expect(canManageUser("admin", "owner", "viewer")).toBe(false);
    expect(canManageUser("owner", "admin", "owner")).toBe(true);
    expect(canManageUser("staff", "viewer", "staff")).toBe(false);
    expect(canManageUser("viewer", "viewer", "staff")).toBe(false);
  });
});

describe("aturan stok", () => {
  const consumable = { item_type: "consumable" as const, current_stock: 5 };
  it("tolak stok keluar melebihi tersedia", () => {
    expect(validateStockOut(consumable, 6)).toMatch(/tidak cukup/);
    expect(validateStockOut(consumable, 5)).toBeNull();
    expect(validateStockOut(consumable, 0)).not.toBeNull();
    expect(validateStockOut(consumable, 1.5)).not.toBeNull();
  });
  it("aset tetap tidak lewat stok in/out", () => {
    const asset = { item_type: "fixed_asset" as const, current_stock: 0 };
    expect(validateStockOut(asset, 1)).not.toBeNull();
    expect(validateStockIn(asset, 1)).not.toBeNull();
    expect(validateStockIn(consumable, 3)).toBeNull();
  });
  it("alert stok minimum inklusif", () => {
    expect(isLowStock({ item_type: "consumable", current_stock: 5, min_stock: 5 })).toBe(true);
    expect(isLowStock({ item_type: "consumable", current_stock: 6, min_stock: 5 })).toBe(false);
    expect(isLowStock({ item_type: "fixed_asset", current_stock: 0, min_stock: 5 })).toBe(false);
  });
});

describe("pinjam, opname, depresiasi, hierarki", () => {
  it("checkout hanya aset tersedia", () => {
    expect(validateCheckout({ item_type: "fixed_asset", status: "available" })).toBeNull();
    expect(validateCheckout({ item_type: "fixed_asset", status: "borrowed" })).not.toBeNull();
    expect(validateCheckout({ item_type: "consumable", status: "available" })).not.toBeNull();
  });
  it("overdue hanya pinjaman aktif lewat jatuh tempo", () => {
    const now = new Date("2026-12-24T00:00:00Z");
    expect(isOverdue({ status: "active", due_at: "2026-12-20T00:00:00Z" }, now)).toBe(true);
    expect(isOverdue({ status: "returned", due_at: "2026-12-20T00:00:00Z" }, now)).toBe(false);
    expect(isOverdue({ status: "active", due_at: "2026-12-30T00:00:00Z" }, now)).toBe(false);
  });
  it("selisih opname", () => {
    expect(opnameDiff(10, 10)).toBe("sesuai");
    expect(opnameDiff(10, 8)).toBe("kurang");
    expect(opnameDiff(10, 12)).toBe("lebih");
    expect(opnameDiff(10, null)).toBe("belum-dihitung");
  });
  it("nilai buku garis lurus berhenti di residu", () => {
    const item = { purchase_price: 12_000_000, salvage_value: 0, useful_life_months: 12, purchase_date: "2026-01-01" };
    expect(bookValue(item, new Date("2026-07-02T00:00:00Z"))).toBeLessThan(6_100_000);
    expect(bookValue(item, new Date("2028-01-01T00:00:00Z"))).toBe(0);
    expect(bookValue({ ...item, salvage_value: 1_200_000 }, new Date("2028-01-01T00:00:00Z"))).toBe(1_200_000);
  });
  it("path + turunan lokasi berjenjang", () => {
    const locs = [
      { id: "a", parent_id: null, name: "Gedung A" },
      { id: "b", parent_id: "a", name: "Lantai 2" },
      { id: "c", parent_id: "b", name: "Lab Komputer" },
      { id: "d", parent_id: null, name: "Gudang" },
    ];
    expect(locationPath("c", locs)).toBe("Gedung A / Lantai 2 / Lab Komputer");
    expect([...descendantIds("a", locs)].sort()).toEqual(["a", "b", "c"]);
  });
});
