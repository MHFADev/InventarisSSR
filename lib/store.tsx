"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { demoData } from "./demo-data";
import { uid, validateCheckout, validateStockIn, validateStockOut, canManageUser } from "./rules";
import { emptyData, type AppData, type Condition, type Item, type Profile, type Role } from "./types";

export type Mode = "demo" | "neon";
interface SessionUser { id: string; email: string; full_name: string; role: Role }

interface Store {
  mode: Mode; loading: boolean; error: string | null;
  user: SessionUser | null; data: AppData;
  demoRole: Role; setDemoRole: (r: Role) => void;
  signIn: (email: string, password: string) => Promise<string | null>;
  signInGoogle: (credential: string, nonce: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
  resetDemo: () => void;
  saveItem: (item: Partial<Item> & { name: string; code: string }) => Promise<string | null>;
  deleteItem: (id: string) => Promise<string | null>;
  stockIn: (itemId: string, qty: number, batchCode: string, expiry: string, ref: string, notes: string) => Promise<string | null>;
  stockOut: (itemId: string, qty: number, ref: string, notes: string) => Promise<string | null>;
  transfer: (itemId: string, toLocationId: string, notes: string) => Promise<string | null>;
  checkout: (itemId: string, name: string, contact: string, unit: string, dueAt: string, notes: string) => Promise<string | null>;
  checkin: (loanId: string, condition: Condition, notes: string) => Promise<string | null>;
  saveMaster: (kind: "inv_locations" | "inv_categories" | "inv_units", row: Record<string, unknown>) => Promise<string | null>;
  deleteMaster: (kind: "inv_locations" | "inv_categories" | "inv_units", id: string) => Promise<string | null>;
  saveMaintenance: (row: Record<string, unknown>) => Promise<string | null>;
  createOpname: (title: string, locationId: string | null) => Promise<string | null>;
  updateOpnameEntry: (entryId: string, counted: number | null, foundLocationId: string | null) => Promise<string | null>;
  setOpnameStatus: (sessionId: string, status: string) => Promise<string | null>;
  approveOpname: (sessionId: string) => Promise<string | null>;
  updateProfileRole: (profileId: string, role: Role, isActive: boolean) => Promise<string | null>;
  addProfileAccess: (email: string, role: Role, fullName: string, password: string) => Promise<string | null>;
  resetProfilePassword: (profileId: string, password: string) => Promise<string | null>;
  changePassword: (current: string, next: string) => Promise<string | null>;
  saveSettings: (settings: Record<string, unknown>) => Promise<string | null>;
}

const Ctx = createContext<Store | null>(null);
export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore di luar provider");
  return s;
}
const DEMO_KEY = "inventaris-ssr-demo-v1";
const DEMO_SESSION = "inventaris-ssr-demo-session";

export function StoreProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>("demo");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<AppData>(emptyData());
  const [user, setUser] = useState<SessionUser | null>(null);
  const [demoRole, setDemoRoleState] = useState<Role>("owner");
  const dataRef = useRef(data); dataRef.current = data;
  const userRef = useRef(user); userRef.current = user;

  const persistDemo = useCallback((next: AppData) => {
    setData(next);
    try { localStorage.setItem(DEMO_KEY, JSON.stringify(next)); } catch { /* abaikan */ }
  }, []);

  const auditDemo = useCallback((d: AppData, action: string, entity: string, id: string): AppData => ({
    ...d,
    audit: [{ id: uid(), user_id: userRef.current?.id ?? `demo-${demoRole}`, action, entity_type: entity, entity_id: id, before_json: null, after_json: null, created_at: new Date().toISOString() }, ...d.audit],
  }), [demoRole]);

  /** Muat data dari API server sendiri (Neon di belakangnya). */
  const fetchServer = useCallback(async (): Promise<string | null> => {
    const res = await fetch("/api/data", { cache: "no-store" });
    if (res.status === 401) { setUser(null); setData(emptyData()); return null; }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return body.error ?? `Server menjawab ${res.status}.`;
    setUser(body.user);
    setData({ ...emptyData(), ...body.data });
    return null;
  }, []);

  const refresh = useCallback(async () => {
    if (mode === "neon") { const e = await fetchServer(); setError(e); }
  }, [mode, fetchServer]);

  useEffect(() => {
    (async () => {
      let serverMode: Mode = "demo";
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        const body = await res.json().catch(() => ({}));
        if (body.mode === "neon") serverMode = "neon";
        setMode(serverMode);
        if (serverMode === "neon") {
          if (body.user) { const e = await fetchServer(); setError(e); }
          setLoading(false);
          return;
        }
      } catch { /* server tidak terjangkau: jatuh ke demo berlabel */ }
      let initial = demoData();
      try {
        const saved = localStorage.getItem(DEMO_KEY);
        if (saved) initial = { ...demoData(), ...JSON.parse(saved) };
        const sess = localStorage.getItem(DEMO_SESSION);
        if (sess) {
          const role = (JSON.parse(sess).role ?? "owner") as Role;
          setDemoRoleState(role);
          const p = initial.profiles.find((x) => x.role === role) ?? initial.profiles[0];
          setUser({ id: p.id, email: p.email, full_name: p.full_name, role });
        }
      } catch { /* data demo segar */ }
      setData(initial);
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setDemoRole = useCallback((r: Role) => {
    setDemoRoleState(r);
    const p = dataRef.current.profiles.find((x) => x.role === r);
    const u = { id: p?.id ?? `demo-${r}`, email: p?.email ?? `${r}@demo.ssr`, full_name: p?.full_name ?? `Demo ${r}`, role: r };
    setUser(u);
    try { localStorage.setItem(DEMO_SESSION, JSON.stringify({ role: r })); } catch { /* abaikan */ }
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<string | null> => {
    if (mode === "demo") {
      const p = dataRef.current.profiles.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
      const role = p?.role ?? "owner";
      setDemoRole(role);
      return null;
    }
    const res = await fetch("/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), password }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return body.error ?? "Login gagal.";
    setLoading(true);
    const err = await fetchServer();
    setLoading(false);
    return err;
  }, [mode, setDemoRole, fetchServer]);


  const signInGoogle = useCallback(async (credential: string, nonce: string): Promise<string | null> => {
    const res = await fetch("/api/auth/google", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential, nonce }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return body.error ?? "Login Google gagal.";
    setLoading(true);
    const err = await fetchServer();
    setLoading(false);
    return err;
  }, [fetchServer]);

  const signOut = useCallback(async () => {
    if (mode === "neon") await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    try { localStorage.removeItem(DEMO_SESSION); } catch { /* abaikan */ }
    setUser(null);
  }, [mode]);

  const resetDemo = useCallback(() => {
    if (mode !== "demo") return;
    persistDemo(demoData());
  }, [mode, persistDemo]);

  /** Mutasi ke API server sendiri; error server ditampilkan apa adanya. */
  const apiMutation = useCallback(async (action: string, payload: Record<string, unknown>): Promise<string | null> => {
    const res = await fetch("/api/mutations", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, payload }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return body.error ?? `Server menjawab ${res.status}.`;
    return null;
  }, []);

  /** Jalankan mutasi: demo = ubah state lokal; neon = API server lalu refetch. */
  const mutate = useCallback(async (
    demoFn: (d: AppData) => AppData | string,
    serverFn: () => Promise<string | null>,
  ): Promise<string | null> => {
    if (mode === "demo") {
      const result = demoFn(structuredClone(dataRef.current));
      if (typeof result === "string") return result;
      persistDemo(result);
      return null;
    }
    const e = await serverFn();
    if (e) return e;
    return fetchServer();
  }, [mode, persistDemo, fetchServer]);

  const store: Store = {
    mode, loading, error, user, data, demoRole, setDemoRole,
    signIn, signInGoogle, signOut, refresh, resetDemo,

    saveItem: (input) => mutate(
      (d) => {
        const dup = d.items.find((i) => i.code === input.code && i.id !== input.id);
        if (dup) return `Kode ${input.code} sudah dipakai barang lain.`;
        if (input.serial_number) {
          const dupSn = d.items.find((i) => i.serial_number === input.serial_number && i.id !== input.id);
          if (dupSn) return `Nomor seri ${input.serial_number} sudah dipakai.`;
        }
        if (input.id) {
          const idx = d.items.findIndex((i) => i.id === input.id);
          if (idx < 0) return "Barang tidak ditemukan.";
          d.items[idx] = { ...d.items[idx], ...input } as Item;
          return auditDemo(d, "update", "inv_items", input.id);
        }
        const item = {
          condition: "good", status: "available", purchase_price: 0, salvage_value: 0,
          useful_life_months: null, purchase_date: null, warranty_end_date: null,
          min_stock: 0, current_stock: 0, notes: "", serial_number: null,
          category_id: null, location_id: null, unit_id: null, item_type: "consumable",
          ...input, id: uid(),
        } as Item;
        d.items = [item, ...d.items];
        return auditDemo(d, "create", "inv_items", item.id);
      },
      () => apiMutation("saveItem", { ...input }),
    ),

    deleteItem: (id) => mutate(
      (d) => { d.items = d.items.filter((i) => i.id !== id); return auditDemo(d, "delete", "inv_items", id); },
      () => apiMutation("deleteItem", { id }),
    ),

    stockIn: (itemId, qty, batchCode, expiry, ref, notes) => mutate(
      (d) => {
        const item = d.items.find((i) => i.id === itemId);
        if (!item) return "Barang tidak ditemukan.";
        const v = validateStockIn(item, qty); if (v) return v;
        item.current_stock += qty;
        let batchId: string | null = null;
        if (batchCode.trim()) {
          const existing = d.batches.find((b) => b.item_id === itemId && b.batch_code === batchCode.trim());
          if (existing) { existing.qty_cached += qty; batchId = existing.id; }
          else {
            batchId = uid();
            d.batches.push({ id: batchId, item_id: itemId, location_id: item.location_id, batch_code: batchCode.trim(), expiry_date: expiry || null, unit_cost: item.purchase_price, qty_cached: qty });
          }
        }
        d.movements = [{ id: uid(), item_id: itemId, batch_id: batchId, movement_type: "in", qty_delta: qty, to_location_id: item.location_id, ref_doc: ref, notes, performed_by: userRef.current?.id, created_at: new Date().toISOString() }, ...d.movements];
        return auditDemo(d, "inv_stock_in", "inv_items", itemId);
      },
      () => apiMutation("stockIn", {
        item_id: itemId, qty, batch_code: batchCode || null,
        expiry_date: expiry || null, ref_doc: ref, notes,
      }),
    ),

    stockOut: (itemId, qty, ref, notes) => mutate(
      (d) => {
        const item = d.items.find((i) => i.id === itemId);
        if (!item) return "Barang tidak ditemukan.";
        const v = validateStockOut(item, qty); if (v) return v;
        item.current_stock -= qty;
        let remaining = qty;
        const batches = d.batches.filter((b) => b.item_id === itemId && b.qty_cached > 0)
          .sort((a, b) => (a.expiry_date ?? "9999").localeCompare(b.expiry_date ?? "9999"));
        for (const b of batches) {
          if (remaining <= 0) break;
          const take = Math.min(b.qty_cached, remaining);
          b.qty_cached -= take; remaining -= take;
        }
        d.movements = [{ id: uid(), item_id: itemId, movement_type: "out", qty_delta: -qty, from_location_id: item.location_id, ref_doc: ref, notes, performed_by: userRef.current?.id, created_at: new Date().toISOString() }, ...d.movements];
        return auditDemo(d, "inv_stock_out", "inv_items", itemId);
      },
      () => apiMutation("stockOut", { item_id: itemId, qty, ref_doc: ref, notes }),
    ),

    transfer: (itemId, toLocationId, notes) => mutate(
      (d) => {
        const item = d.items.find((i) => i.id === itemId);
        if (!item) return "Barang tidak ditemukan.";
        const from = item.location_id;
        item.location_id = toLocationId;
        d.batches.forEach((b) => { if (b.item_id === itemId) b.location_id = toLocationId; });
        d.movements = [{ id: uid(), item_id: itemId, movement_type: "transfer", qty_delta: item.item_type === "consumable" ? Math.max(item.current_stock, 1) : 1, from_location_id: from, to_location_id: toLocationId, ref_doc: "", notes, performed_by: userRef.current?.id, created_at: new Date().toISOString() }, ...d.movements];
        return auditDemo(d, "transfer", "inv_items", itemId);
      },
      () => apiMutation("transfer", { item_id: itemId, to_location_id: toLocationId, notes }),
    ),

    checkout: (itemId, name, contact, unit, dueAt, notes) => mutate(
      (d) => {
        const item = d.items.find((i) => i.id === itemId);
        if (!item) return "Barang tidak ditemukan.";
        const v = validateCheckout(item); if (v) return v;
        if (!name.trim()) return "Nama peminjam wajib diisi.";
        item.status = "borrowed";
        d.loans = [{ id: uid(), item_id: itemId, borrower_name: name.trim(), borrower_contact: contact, borrower_unit: unit, checkout_at: new Date().toISOString(), due_at: dueAt, checkin_at: null, checkout_condition: item.condition, checkin_condition: null, status: "active", notes }, ...d.loans];
        return auditDemo(d, "check_out", "inv_loans", itemId);
      },
      () => apiMutation("checkout", {
        item_id: itemId, borrower_name: name, borrower_contact: contact,
        borrower_unit: unit, due_at: dueAt, notes,
      }),
    ),

    checkin: (loanId, condition, notes) => mutate(
      (d) => {
        const loan = d.loans.find((l) => l.id === loanId);
        if (!loan || loan.status !== "active") return "Pinjaman aktif tidak ditemukan.";
        loan.status = condition === "lost" ? "lost" : "returned";
        loan.checkin_at = new Date().toISOString();
        loan.checkin_condition = condition;
        if (notes) loan.notes = `${loan.notes} | Kembali: ${notes}`;
        const item = d.items.find((i) => i.id === loan.item_id);
        if (item) {
          item.condition = condition;
          item.status = condition === "major_damage" || condition === "minor_damage" ? "maintenance"
            : condition === "lost" || condition === "disposed" ? "retired" : "available";
        }
        return auditDemo(d, "check_in", "inv_loans", loanId);
      },
      () => apiMutation("checkin", { loan_id: loanId, checkin_condition: condition, notes }),
    ),

    saveMaster: (kind, row) => mutate(
      (d) => {
        const list = (kind === "inv_locations" ? d.locations
          : kind === "inv_categories" ? d.categories : d.units) as unknown as Record<string, unknown>[];
        if (row.id) {
          const idx = list.findIndex((r) => r.id === row.id);
          if (idx < 0) return "Data tidak ditemukan.";
          list[idx] = { ...list[idx], ...row };
        } else list.push({ ...row, id: uid() });
        return auditDemo(d, row.id ? "update" : "create", kind, String(row.id ?? ""));
      },
      () => apiMutation("saveMaster", { kind, row }),
    ),

    deleteMaster: (kind, id) => mutate(
      (d) => {
        const used = kind === "inv_locations"
          ? d.items.some((i) => i.location_id === id) || d.locations.some((l) => l.parent_id === id)
          : kind === "inv_categories"
            ? d.items.some((i) => i.category_id === id) || d.categories.some((c) => c.parent_id === id)
            : d.items.some((i) => i.unit_id === id);
        if (used) return "Masih dipakai barang/turunan, penghapusan diblokir.";
        const key = kind.slice(4) as "locations" | "categories" | "units";
        (d as unknown as Record<string, unknown[]>)[key] =
          (d[key] as { id: string }[]).filter((r) => r.id !== id);
        return auditDemo(d, "delete", kind, id);
      },
      () => apiMutation("deleteMaster", { kind, id }),
    ),

    saveMaintenance: (row) => mutate(
      (d) => {
        if (row.id) {
          const idx = d.maintenance.findIndex((m) => m.id === row.id);
          if (idx < 0) return "Data tidak ditemukan.";
          d.maintenance[idx] = { ...d.maintenance[idx], ...row } as typeof d.maintenance[number];
        } else d.maintenance = [{ completed_date: null, interval_months: null, vendor: "", cost: 0, description: "", status: "scheduled", ...row, id: uid() } as typeof d.maintenance[number], ...d.maintenance];
        return auditDemo(d, row.id ? "update" : "create", "inv_maintenance_records", String(row.id ?? ""));
      },
      () => apiMutation("saveMaintenance", { ...row }),
    ),

    createOpname: (title, locationId) => mutate(
      (d) => {
        const sessionId = uid();
        const scope = d.items.filter((i) => !locationId || i.location_id === locationId);
        if (scope.length === 0) return "Tidak ada barang di cakupan lokasi itu.";
        d.opnameSessions = [{ id: sessionId, title, location_id: locationId, status: "draft", notes: "", created_by: userRef.current?.id, created_at: new Date().toISOString() }, ...d.opnameSessions];
        d.opnameEntries = [...scope.map((i) => ({
          id: uid(), session_id: sessionId, item_id: i.id,
          expected_qty: i.item_type === "consumable" ? i.current_stock : 1,
          counted_qty: null, found_location_id: null, notes: "",
        })), ...d.opnameEntries];
        return auditDemo(d, "create", "inv_opname_sessions", sessionId);
      },
      () => apiMutation("createOpname", { title, location_id: locationId }),
    ),

    updateOpnameEntry: (entryId, counted, foundLocationId) => mutate(
      (d) => {
        const entry = d.opnameEntries.find((e) => e.id === entryId);
        if (!entry) return "Baris opname tidak ditemukan.";
        const session = d.opnameSessions.find((s) => s.id === entry.session_id);
        if (session?.status === "approved") return "Sesi sudah di-approve, tidak bisa diubah.";
        entry.counted_qty = counted;
        entry.found_location_id = foundLocationId;
        return d;
      },
      () => apiMutation("updateOpnameEntry", {
        entry_id: entryId, counted_qty: counted, found_location_id: foundLocationId,
      }),
    ),

    setOpnameStatus: (sessionId, status) => mutate(
      (d) => {
        const s = d.opnameSessions.find((x) => x.id === sessionId);
        if (!s) return "Sesi tidak ditemukan.";
        if (s.status === "approved") return "Sesi sudah di-approve.";
        s.status = status as typeof s.status;
        return auditDemo(d, "update", "inv_opname_sessions", sessionId);
      },
      () => apiMutation("setOpnameStatus", { session_id: sessionId, status }),
    ),

    approveOpname: (sessionId) => mutate(
      (d) => {
        const s = d.opnameSessions.find((x) => x.id === sessionId);
        if (!s) return "Sesi tidak ditemukan.";
        if (s.status === "approved") return "Sesi sudah di-approve.";
        for (const entry of d.opnameEntries.filter((e) => e.session_id === sessionId && e.counted_qty !== null)) {
          const item = d.items.find((i) => i.id === entry.item_id);
          if (!item) continue;
          if (item.item_type === "consumable") {
            const diff = (entry.counted_qty as number) - item.current_stock;
            if (diff !== 0) {
              item.current_stock = entry.counted_qty as number;
              d.movements = [{ id: uid(), item_id: item.id, movement_type: "adjust", qty_delta: diff, ref_doc: `OPNAME-${sessionId.slice(0, 8)}`, notes: `Penyesuaian opname: ${s.title}`, performed_by: userRef.current?.id, created_at: new Date().toISOString() }, ...d.movements];
            }
          }
          if (entry.found_location_id) item.location_id = entry.found_location_id;
        }
        s.status = "approved";
        s.approved_by = userRef.current?.id;
        s.approved_at = new Date().toISOString();
        return auditDemo(d, "inv_opname_approve", "inv_opname_sessions", sessionId);
      },
      () => apiMutation("approveOpname", { session_id: sessionId }),
    ),

    updateProfileRole: (profileId, role, isActive) => mutate(
      (d) => {
        const target = d.profiles.find((p) => p.id === profileId);
        if (!target) return "Pengguna tidak ditemukan.";
        const actor = userRef.current?.role ?? "viewer";
        if (!canManageUser(actor, target.role, role))
          return actor === "admin" ? "Admin hanya boleh mengelola staff/viewer." : "Tidak berhak mengubah role ini.";
        if (target.role === "owner" && (role !== "owner" || !isActive)) {
          const otherOwners = d.profiles.filter((p) => p.role === "owner" && p.is_active && p.id !== profileId);
          if (otherOwners.length === 0) return "Owner aktif terakhir tidak boleh diturunkan/dinonaktifkan.";
        }
        target.role = role; target.is_active = isActive;
        return auditDemo(d, "update", "inv_profiles", profileId);
      },
      () => apiMutation("updateProfileRole", { profile_id: profileId, role, is_active: isActive }),
    ),

    addProfileAccess: (email, role, fullName, password) => mutate(
      (d) => {
        const actor = userRef.current?.role ?? "viewer";
        if (!canManageUser(actor, role, role))
          return actor === "admin" ? "Admin hanya boleh memberi role staff/viewer." : "Tidak berhak memberi akses.";
        const clean = email.trim().toLowerCase();
        if (!clean.includes("@")) return "Email tidak valid.";
        if (d.profiles.some((p) => p.email.toLowerCase() === clean))
          return "Email itu sudah punya akses inventaris.";
        const profile = { id: uid(), email: clean, full_name: fullName.trim(), role, is_active: true };
        d.profiles = [...d.profiles, profile];
        return auditDemo(d, "create", "inv_profiles", profile.id);
      },
      () => apiMutation("addProfileAccess", {
        email: email.trim(), role, full_name: fullName.trim(), password,
      }),
    ),

    resetProfilePassword: (profileId, password) => mutate(
      () => "Mode demo: password contoh tidak bisa direset.",
      () => apiMutation("resetProfilePassword", { profile_id: profileId, password }),
    ),

    changePassword: async (current, next) => {
      if (mode === "demo") return "Mode demo: tidak ada password asli untuk diganti.";
      const res = await fetch("/api/auth/change-password", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: current, new_password: next }),
      });
      const body = await res.json().catch(() => ({}));
      return res.ok ? null : (body.error ?? "Gagal mengganti kata sandi.");
    },

    saveSettings: (settings) => mutate(
      (d) => { d.settings = { ...d.settings, ...settings }; return auditDemo(d, "update", "inv_app_settings", ""); },
      () => apiMutation("saveSettings", { settings }),
    ),
  };

  const value = useMemo(() => store, [store]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export type { Profile };
