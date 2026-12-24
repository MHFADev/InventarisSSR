import type { AppData } from "./types";

/** Data CONTOH mode demo lokal. Bukan data inventaris asli Politeknik SSR. */
const d = (daysFromNow: number) => {
  const t = new Date(); t.setDate(t.getDate() + daysFromNow);
  return t.toISOString();
};
const day = (daysFromNow: number) => d(daysFromNow).slice(0, 10);

export function demoData(): AppData {
  return {
    profiles: [
      { id: "demo-owner", email: "owner@demo.ssr", full_name: "Owner Demo", role: "owner", is_active: true },
      { id: "demo-admin", email: "admin@demo.ssr", full_name: "Admin Demo", role: "admin", is_active: true },
      { id: "demo-staff", email: "staff@demo.ssr", full_name: "Staff Demo", role: "staff", is_active: true },
      { id: "demo-viewer", email: "viewer@demo.ssr", full_name: "Viewer Demo", role: "viewer", is_active: true },
      { id: "demo-staff2", email: "petugas@demo.ssr", full_name: "Petugas Gudang Demo", role: "staff", is_active: true },
    ],
    locations: [
      { id: "loc-gedung-a", parent_id: null, code: "GDG-A", name: "Gedung A" },
      { id: "loc-a2", parent_id: "loc-gedung-a", code: "GDG-A-L2", name: "Lantai 2" },
      { id: "loc-lab", parent_id: "loc-a2", code: "LAB-KOMP", name: "Lab Komputer" },
      { id: "loc-lab-rak", parent_id: "loc-lab", code: "LAB-KOMP-RAK1", name: "Rak Server" },
      { id: "loc-gudang", parent_id: null, code: "GDG-UTAMA", name: "Gudang Utama" },
      { id: "loc-gudang-atk", parent_id: "loc-gudang", code: "GDG-ATK", name: "Rak ATK" },
      { id: "loc-tu", parent_id: null, code: "RUANG-TU", name: "Ruang Tata Usaha" },
    ],
    categories: [
      { id: "cat-it", parent_id: null, name: "Perangkat IT", default_type: "fixed_asset" },
      { id: "cat-it-laptop", parent_id: "cat-it", name: "Laptop", default_type: "fixed_asset" },
      { id: "cat-it-jaringan", parent_id: "cat-it", name: "Jaringan", default_type: "fixed_asset" },
      { id: "cat-furnitur", parent_id: null, name: "Furnitur", default_type: "fixed_asset" },
      { id: "cat-atk", parent_id: null, name: "ATK", default_type: "consumable" },
      { id: "cat-bahan", parent_id: null, name: "Bahan Praktik", default_type: "consumable" },
    ],
    units: [
      { id: "unit-unit", code: "unit", name: "Unit" },
      { id: "unit-pcs", code: "pcs", name: "Pcs" },
      { id: "unit-box", code: "box", name: "Box" },
      { id: "unit-rim", code: "rim", name: "Rim" },
      { id: "unit-liter", code: "liter", name: "Liter" },
      { id: "unit-set", code: "set", name: "Set" },
    ],
    items: [
      { id: "item-laptop-1", item_type: "fixed_asset", code: "SSR-IT-2024-0001", serial_number: "DEMO-SN-LTP-001", name: "Laptop Lab 01 (Contoh)", category_id: "cat-it-laptop", location_id: "loc-lab", unit_id: "unit-unit", condition: "good", status: "available", purchase_price: 8500000, salvage_value: 850000, useful_life_months: 48, purchase_date: day(-540), warranty_end_date: day(180), min_stock: 0, current_stock: 0, notes: "Data contoh demo." },
      { id: "item-laptop-2", item_type: "fixed_asset", code: "SSR-IT-2024-0002", serial_number: "DEMO-SN-LTP-002", name: "Laptop Lab 02 (Contoh)", category_id: "cat-it-laptop", location_id: "loc-lab", unit_id: "unit-unit", condition: "good", status: "borrowed", purchase_price: 8500000, salvage_value: 850000, useful_life_months: 48, purchase_date: day(-540), warranty_end_date: day(180), min_stock: 0, current_stock: 0, notes: "Data contoh demo." },
      { id: "item-proyektor", item_type: "fixed_asset", code: "SSR-IT-2023-0010", serial_number: "DEMO-SN-PRJ-010", name: "Proyektor Ruang Kelas (Contoh)", category_id: "cat-it", location_id: "loc-tu", unit_id: "unit-unit", condition: "minor_damage", status: "borrowed", purchase_price: 6200000, salvage_value: 620000, useful_life_months: 60, purchase_date: day(-900), warranty_end_date: day(-100), min_stock: 0, current_stock: 0, notes: "Lampu mulai redup (contoh)." },
      { id: "item-switch", item_type: "fixed_asset", code: "SSR-NET-2025-0003", serial_number: "DEMO-SN-SW-003", name: "Switch 24 Port (Contoh)", category_id: "cat-it-jaringan", location_id: "loc-lab-rak", unit_id: "unit-unit", condition: "good", status: "available", purchase_price: 2400000, salvage_value: 240000, useful_life_months: 60, purchase_date: day(-300), warranty_end_date: day(400), min_stock: 0, current_stock: 0, notes: "Data contoh demo." },
      { id: "item-meja", item_type: "fixed_asset", code: "SSR-FRN-2022-0021", serial_number: null, name: "Meja Kerja TU (Contoh)", category_id: "cat-furnitur", location_id: "loc-tu", unit_id: "unit-unit", condition: "good", status: "available", purchase_price: 1750000, salvage_value: 175000, useful_life_months: 96, purchase_date: day(-1200), warranty_end_date: null, min_stock: 0, current_stock: 0, notes: "Data contoh demo." },
      { id: "item-kertas", item_type: "consumable", code: "SSR-ATK-KRT-A4", serial_number: null, name: "Kertas A4 80gsm (Contoh)", category_id: "cat-atk", location_id: "loc-gudang-atk", unit_id: "unit-rim", condition: "good", status: "available", purchase_price: 52000, salvage_value: 0, useful_life_months: null, purchase_date: day(-30), warranty_end_date: null, min_stock: 10, current_stock: 8, notes: "Di bawah minimum (contoh alert)." },
      { id: "item-tinta", item_type: "consumable", code: "SSR-ATK-TNT-664", serial_number: null, name: "Tinta Printer 664 Hitam (Contoh)", category_id: "cat-atk", location_id: "loc-gudang-atk", unit_id: "unit-pcs", condition: "good", status: "available", purchase_price: 95000, salvage_value: 0, useful_life_months: null, purchase_date: day(-60), warranty_end_date: null, min_stock: 4, current_stock: 14, notes: "Data contoh demo." },
      { id: "item-kabel", item_type: "consumable", code: "SSR-NET-UTP-CAT6", serial_number: null, name: "Kabel UTP Cat6 (Contoh)", category_id: "cat-bahan", location_id: "loc-gudang", unit_id: "unit-box", condition: "good", status: "available", purchase_price: 780000, salvage_value: 0, useful_life_months: null, purchase_date: day(-90), warranty_end_date: null, min_stock: 1, current_stock: 3, notes: "Data contoh demo." },
      { id: "item-spidol", item_type: "consumable", code: "SSR-ATK-SPD-WB", serial_number: null, name: "Spidol Whiteboard (Contoh)", category_id: "cat-atk", location_id: "loc-gudang-atk", unit_id: "unit-box", condition: "good", status: "available", purchase_price: 68000, salvage_value: 0, useful_life_months: null, purchase_date: day(-20), warranty_end_date: null, min_stock: 2, current_stock: 6, notes: "Data contoh demo." },
    ],
    batches: [
      { id: "batch-kertas-1", item_id: "item-kertas", location_id: "loc-gudang-atk", batch_code: "DEMO-B-2026-11", expiry_date: null, unit_cost: 52000, qty_cached: 8 },
      { id: "batch-tinta-1", item_id: "item-tinta", location_id: "loc-gudang-atk", batch_code: "DEMO-B-TNT-01", expiry_date: day(20), unit_cost: 95000, qty_cached: 6 },
      { id: "batch-tinta-2", item_id: "item-tinta", location_id: "loc-gudang-atk", batch_code: "DEMO-B-TNT-02", expiry_date: day(240), unit_cost: 97000, qty_cached: 8 },
    ],
    movements: [
      { id: "mov-1", item_id: "item-kertas", movement_type: "in", qty_delta: 20, ref_doc: "DEMO-PO-001", notes: "Pembelian contoh", performed_by: "demo-staff", created_at: d(-12) },
      { id: "mov-2", item_id: "item-kertas", movement_type: "out", qty_delta: -7, ref_doc: "DEMO-OUT-001", notes: "Pemakaian TU (contoh)", performed_by: "demo-staff", created_at: d(-5) },
      { id: "mov-3", item_id: "item-tinta", movement_type: "in", qty_delta: 14, ref_doc: "DEMO-PO-002", notes: "Pembelian contoh", performed_by: "demo-admin", created_at: d(-9) },
      { id: "mov-4", item_id: "item-spidol", movement_type: "out", qty_delta: -2, ref_doc: "DEMO-OUT-002", notes: "Kelas (contoh)", performed_by: "demo-staff", created_at: d(-2) },
      { id: "mov-5", item_id: "item-kertas", movement_type: "out", qty_delta: -5, ref_doc: "DEMO-OUT-003", notes: "Ujian (contoh)", performed_by: "demo-staff", created_at: d(-1) },
    ],
    loans: [
      { id: "loan-1", item_id: "item-laptop-2", borrower_name: "Peminjam Contoh A", borrower_contact: "-", borrower_unit: "Lab Komputer", checkout_at: d(-3), due_at: d(4), checkin_at: null, checkout_condition: "good", checkin_condition: null, status: "active", notes: "Praktik (contoh)." },
      { id: "loan-2", item_id: "item-proyektor", borrower_name: "Peminjam Contoh B", borrower_contact: "-", borrower_unit: "Ruang Kelas", checkout_at: d(-10), due_at: d(-3), checkin_at: null, checkout_condition: "minor_damage", checkin_condition: null, status: "active", notes: "Terlambat (contoh alert)." },
    ],
    maintenance: [
      { id: "maint-1", item_id: "item-switch", schedule_date: day(9), completed_date: null, interval_months: 6, vendor: "Internal IT", cost: 0, description: "Pemeriksaan berkala switch (contoh).", status: "scheduled" },
      { id: "maint-2", item_id: "item-laptop-1", schedule_date: day(-40), completed_date: day(-38), interval_months: 6, vendor: "Internal IT", cost: 150000, description: "Bersihkan kipas + update (contoh).", status: "done" },
    ],
    opnameSessions: [
      { id: "opname-1", title: "Opname Gudang ATK (Contoh)", location_id: "loc-gudang-atk", status: "draft", notes: "Sesi contoh.", created_by: "demo-staff", created_at: d(-1) },
    ],
    opnameEntries: [
      { id: "op-entry-1", session_id: "opname-1", item_id: "item-kertas", expected_qty: 8, counted_qty: null, found_location_id: null, notes: "" },
      { id: "op-entry-2", session_id: "opname-1", item_id: "item-tinta", expected_qty: 14, counted_qty: null, found_location_id: null, notes: "" },
      { id: "op-entry-3", session_id: "opname-1", item_id: "item-spidol", expected_qty: 6, counted_qty: null, found_location_id: null, notes: "" },
    ],
    audit: [
      { id: "audit-1", user_id: "demo-staff", action: "create", entity_type: "inv_items", entity_id: "item-kertas", before_json: null, after_json: { code: "SSR-ATK-KRT-A4" }, created_at: d(-12) },
      { id: "audit-2", user_id: "demo-admin", action: "update", entity_type: "inv_items", entity_id: "item-proyektor", before_json: { status: "available" }, after_json: { status: "borrowed" }, created_at: d(-10) },
    ],
    settings: {
      institution: { name: "Politeknik SSR", app_name: "Inventaris SSR" },
      alerts: { expiry_warning_days: 30, maintenance_warning_days: 14 },
    },
  };
}
