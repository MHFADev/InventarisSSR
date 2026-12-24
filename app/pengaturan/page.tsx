"use client";
import { useState } from "react";
import { Database, Pencil, Plus, Repeat, Settings, Trash } from "@coolicons/react/line/regular";
import { useStore } from "@/lib/store";
import { canManageSettings, canOperate, locationPath } from "@/lib/rules";
import { Badge, btnDanger, btnGhost, btnPrimary, cardCls, ErrorNote, Field, inputCls, Modal, PageHead } from "@/components/ui";

type MasterKind = "inv_locations" | "inv_categories" | "inv_units";

export default function PengaturanPage() {
  const { data, user, mode, saveSettings, saveMaster, deleteMaster, resetDemo, changePassword } = useStore();
  const [pwForm, setPwForm] = useState({ current: "", next: "" });
  const manage = user ? canManageSettings(user.role) : false;
  const operate = user ? canOperate(user.role) : false;
  const institution = (data.settings.institution as { name?: string; app_name?: string } | undefined) ?? {};
  const alerts = (data.settings.alerts as { expiry_warning_days?: number; maintenance_warning_days?: number } | undefined) ?? {};
  const [form, setForm] = useState({
    name: institution.name ?? "Politeknik SSR",
    appName: institution.app_name ?? "Inventaris SSR",
    expiryDays: String(alerts.expiry_warning_days ?? 30),
    maintDays: String(alerts.maintenance_warning_days ?? 14),
  });
  const [masterModal, setMasterModal] = useState<{ kind: MasterKind; row?: Record<string, unknown> } | null>(null);
  const [masterForm, setMasterForm] = useState({ name: "", code: "", parent_id: "", default_type: "consumable" });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<string | null>, ok: string) => {
    setBusy(true); setError(null); setNotice(null);
    const err = await fn();
    setBusy(false);
    if (err) setError(err); else setNotice(ok);
    return err;
  };

  const openMaster = (kind: MasterKind, row?: Record<string, unknown>) => {
    setError(null);
    setMasterModal({ kind, row });
    setMasterForm({
      name: String(row?.name ?? ""),
      code: String(row?.code ?? ""),
      parent_id: String(row?.parent_id ?? ""),
      default_type: String(row?.default_type ?? "consumable"),
    });
  };

  const masterSection = (
    kind: MasterKind, title: string,
    rows: { id: string; name: string; sub: string }[],
  ) => (
    <section className={cardCls} aria-label={title}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-bold text-ink">{title} ({rows.length})</h2>
        {operate ? (
          <button type="button" className={btnGhost} onClick={() => openMaster(kind)}>
            <Plus size={16} aria-hidden /> Tambah
          </button>
        ) : null}
      </div>
      {rows.length === 0 ? <p className="text-sm text-muted-ssr">Belum ada data.</p> : (
        <ul className="divide-y divide-hairline text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex min-h-11 items-center justify-between gap-2 py-2">
              <span className="min-w-0">
                <span className="block truncate font-medium text-ink">{r.name}</span>
                <span className="num block truncate text-xs text-muted-ssr">{r.sub}</span>
              </span>
              {operate ? (
                <span className="flex shrink-0 gap-1">
                  <button type="button" aria-label={`Ubah ${r.name}`}
                    onClick={() => openMaster(kind, ((kind === "inv_locations" ? data.locations : kind === "inv_categories" ? data.categories : data.units) as unknown as Record<string, unknown>[]).find((x) => x.id === r.id))}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-[10px] text-ink hover:bg-paper">
                    <Pencil size={17} />
                  </button>
                  <button type="button" aria-label={`Hapus ${r.name}`}
                    onClick={async () => {
                      if (!window.confirm(`Hapus ${r.name}? Yang masih dipakai barang akan diblokir.`)) return;
                      await run(() => deleteMaster(kind, r.id), `${r.name} dihapus.`);
                    }}
                    className="flex min-h-11 min-w-11 items-center justify-center rounded-[10px] text-alert hover:bg-alert-soft">
                    <Trash size={17} />
                  </button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <>
      <PageHead title="Pengaturan"
        sub="Identitas instansi, ambang peringatan, dan master data lokasi/kategori/satuan berjenjang."
        action={manage ? undefined : <Badge tone="gray">{operate ? "Setting: admin/owner" : "Viewer: hanya lihat"}</Badge>} />
      <ErrorNote message={error} />
      {notice ? (
        <div role="status" className="mb-4 rounded-[10px] border-l-4 border-teal-ssr bg-teal-soft px-4 py-3 text-sm font-medium text-teal-dark">{notice}</div>
      ) : null}

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <section className={cardCls} aria-label="Identitas dan peringatan">
          <h2 className="mb-4 flex items-center gap-2 font-bold text-ink">
            <Settings size={20} className="text-teal-ssr" aria-hidden /> Instansi & peringatan
          </h2>
          <form className="grid min-w-0 gap-4" onSubmit={async (e) => {
            e.preventDefault();
            await run(() => saveSettings({
              institution: { name: form.name, app_name: form.appName },
              alerts: {
                expiry_warning_days: Number(form.expiryDays) || 30,
                maintenance_warning_days: Number(form.maintDays) || 14,
              },
            }), "Pengaturan tersimpan.");
          }}>
            <Field label="Nama instansi">
              <input disabled={!manage} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Nama aplikasi">
              <input disabled={!manage} value={form.appName} onChange={(e) => setForm({ ...form, appName: e.target.value })} className={inputCls} />
            </Field>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <Field label="Peringatan kedaluwarsa (hari)">
                <input type="number" min="1" disabled={!manage} value={form.expiryDays}
                  onChange={(e) => setForm({ ...form, expiryDays: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Peringatan maintenance (hari)">
                <input type="number" min="1" disabled={!manage} value={form.maintDays}
                  onChange={(e) => setForm({ ...form, maintDays: e.target.value })} className={inputCls} />
              </Field>
            </div>
            {manage ? (
              <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "Menyimpan..." : "Simpan pengaturan"}</button>
            ) : <p className="text-sm text-muted-ssr">Hanya admin/owner yang bisa mengubah pengaturan.</p>}
          </form>
        </section>

        {mode === "neon" ? (
          <section className={cardCls} aria-label="Ganti kata sandi">
            <h2 className="mb-3 font-bold text-ink">Ganti kata sandi</h2>
            <form className="space-y-3" onSubmit={async (e) => {
              e.preventDefault();
              await run(() => changePassword(pwForm.current, pwForm.next), "Kata sandi diganti.");
              setPwForm({ current: "", next: "" });
            }}>
              <Field label="Kata sandi saat ini">
                <input type="password" required autoComplete="current-password" value={pwForm.current}
                  onChange={(e) => setPwForm({ ...pwForm, current: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Kata sandi baru (minimal 8 karakter)">
                <input type="password" required minLength={8} autoComplete="new-password" value={pwForm.next}
                  onChange={(e) => setPwForm({ ...pwForm, next: e.target.value })} className={inputCls} />
              </Field>
              <button type="submit" disabled={busy} className={btnPrimary}>Ganti kata sandi</button>
            </form>
          </section>
        ) : null}

        <section className={cardCls} aria-label="Mode data">
          <h2 className="mb-3 flex items-center gap-2 font-bold text-ink">
            <Database size={20} className="text-teal-ssr" aria-hidden /> Mode data
          </h2>
          {mode === "demo" ? (
            <>
              <Badge tone="amber">Mode Demo Lokal</Badge>
              <p className="mt-3 text-sm text-muted-ssr">
                Env server <code className="num">DATABASE_URL</code> belum diisi.
                Semua data contoh tersimpan di localStorage browser ini dan bisa direset.
                Untuk produksi: jalankan <code className="num">neon/0001_inventaris_neon.sql</code>{" "}
                di database Neon, isi DATABASE_URL di server, lalu buat owner pertama
                dengan scripts/create-owner.mjs.
              </p>
              <button type="button" className={`${btnDanger} mt-4`}
                onClick={() => {
                  if (window.confirm("Reset data demo ke contoh awal? Perubahan demo Anda hilang.")) {
                    resetDemo(); setNotice("Data demo direset ke contoh awal.");
                  }
                }}>
                <Repeat size={16} aria-hidden /> Reset data demo
              </button>
            </>
          ) : (
            <>
              <Badge tone="teal">Mode Neon</Badge>
              <p className="mt-3 text-sm text-muted-ssr">
                Data dibaca/ditulis ke Postgres Neon lewat API server aplikasi ini.
                Mutasi stok/pinjam/opname-approve adalah transaksi SQL atomik di server.
              </p>
            </>
          )}
          <dl className="num mt-4 grid grid-cols-2 gap-3 text-sm">
            {[
              ["Barang", data.items.length], ["Pengguna", data.profiles.length],
              ["Lokasi", data.locations.length], ["Kategori", data.categories.length],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-[10px] bg-paper px-3 py-2.5">
                <dt className="text-xs font-semibold tracking-wide text-muted-ssr uppercase">{k}</dt>
                <dd className="kpi-num text-xl font-bold text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-3">
        {masterSection("inv_locations", "Lokasi berjenjang",
          data.locations.map((l) => ({ id: l.id, name: locationPath(l.id, data.locations), sub: l.code })))}
        {masterSection("inv_categories", "Kategori berjenjang",
          data.categories.map((c) => ({
            id: c.id, name: locationPath(c.id, data.categories),
            sub: c.default_type === "fixed_asset" ? "Default aset tetap" : "Default habis pakai",
          })))}
        {masterSection("inv_units", "Satuan",
          data.units.map((u) => ({ id: u.id, name: u.name, sub: u.code })))}
      </div>

      {masterModal ? (
        <Modal title={`${masterModal.row ? "Ubah" : "Tambah"} ${masterModal.kind === "inv_locations" ? "lokasi" : masterModal.kind === "inv_categories" ? "kategori" : "satuan"}`}
          onClose={() => setMasterModal(null)}>
          <ErrorNote message={error} />
          <form className="grid min-w-0 gap-4" onSubmit={async (e) => {
            e.preventDefault();
            const row: Record<string, unknown> = {
              ...(masterModal.row?.id ? { id: masterModal.row.id } : {}),
              name: masterForm.name.trim(),
            };
            if (masterModal.kind !== "inv_categories") row.code = masterForm.code.trim();
            if (masterModal.kind !== "inv_units") row.parent_id = masterForm.parent_id || null;
            if (masterModal.kind === "inv_categories") row.default_type = masterForm.default_type;
            const err = await run(() => saveMaster(masterModal.kind, row), "Master data tersimpan.");
            if (!err) setMasterModal(null);
          }}>
            <Field label="Nama">
              <input required value={masterForm.name} onChange={(e) => setMasterForm({ ...masterForm, name: e.target.value })} className={inputCls} />
            </Field>
            {masterModal.kind !== "inv_categories" ? (
              <Field label="Kode unik">
                <input required value={masterForm.code} onChange={(e) => setMasterForm({ ...masterForm, code: e.target.value })}
                  className={inputCls} placeholder={masterModal.kind === "inv_locations" ? "LAB-KOMP" : "pcs"} />
              </Field>
            ) : null}
            {masterModal.kind !== "inv_units" ? (
              <Field label="Induk (opsional)">
                <select value={masterForm.parent_id} onChange={(e) => setMasterForm({ ...masterForm, parent_id: e.target.value })} className={inputCls}>
                  <option value="">- Paling atas -</option>
                  {(masterModal.kind === "inv_locations" ? data.locations : data.categories)
                    .filter((r) => r.id !== masterModal.row?.id)
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {locationPath(r.id, masterModal.kind === "inv_locations" ? data.locations : data.categories)}
                      </option>
                    ))}
                </select>
              </Field>
            ) : null}
            {masterModal.kind === "inv_categories" ? (
              <Field label="Tipe default barang">
                <select value={masterForm.default_type} onChange={(e) => setMasterForm({ ...masterForm, default_type: e.target.value })} className={inputCls}>
                  <option value="fixed_asset">Aset tetap</option>
                  <option value="consumable">Habis pakai</option>
                </select>
              </Field>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "Menyimpan..." : "Simpan"}</button>
              <button type="button" className={btnGhost} onClick={() => setMasterModal(null)}>Batal</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}
