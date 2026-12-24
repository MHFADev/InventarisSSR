"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Eye, Pencil, Plus, QrCode, Search, Trash, Wrench } from "@coolicons/react/line/regular";
import { useStore } from "@/lib/store";
import {
  bookValue, canOperate, categoryPath, descendantIds, fmtDate, fmtIDR, isLowStock, locationPath,
} from "@/lib/rules";
import { conditionLabel, statusLabel, type Condition, type Item, type ItemStatus, type ItemType } from "@/lib/types";
import { Badge, btnDanger, btnGhost, btnPrimary, cardCls, Empty, ErrorNote, Field, inputCls, Modal, PageHead } from "@/components/ui";

function treeOptions(rows: { id: string; parent_id: string | null; name: string }[]) {
  const out: { id: string; label: string }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const r of rows.filter((x) => x.parent_id === parent)) {
      out.push({ id: r.id, label: `${"— ".repeat(depth)}${r.name}` });
      walk(r.id, depth + 1);
    }
  };
  walk(null, 0);
  // Baris yatim (parent terhapus) tetap tampil.
  for (const r of rows) if (!out.some((o) => o.id === r.id)) out.push({ id: r.id, label: r.name });
  return out;
}

const blank = {
  item_type: "fixed_asset" as ItemType, code: "", serial_number: "", name: "",
  category_id: "", location_id: "", unit_id: "", condition: "good" as Condition,
  status: "available" as ItemStatus, purchase_price: "0", salvage_value: "0",
  useful_life_months: "", purchase_date: "", warranty_end_date: "", min_stock: "0", notes: "",
};

export default function BarangPage() {
  const { data, user, saveItem, deleteItem, saveMaintenance } = useStore();
  const operate = user ? canOperate(user.role) : false;
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [unitFilter, setUnitFilter] = useState("all");
  const [editing, setEditing] = useState<Partial<Item> | null>(null);
  const [form, setForm] = useState(blank);
  const [detail, setDetail] = useState<Item | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [maintForm, setMaintForm] = useState({ schedule_date: "", vendor: "", cost: "0", description: "", interval_months: "" });

  const catOptions = useMemo(() => treeOptions(data.categories), [data.categories]);
  const locOptions = useMemo(() => treeOptions(data.locations), [data.locations]);

  const filtered = data.items.filter((i) => {
    const q = query.trim().toLowerCase();
    if (q && !`${i.name} ${i.code} ${i.serial_number ?? ""}`.toLowerCase().includes(q)) return false;
    if (typeFilter !== "all" && i.item_type !== typeFilter) return false;
    if (categoryFilter !== "all" && !(i.category_id && descendantIds(categoryFilter, data.categories).has(i.category_id))) return false;
    if (locationFilter !== "all" && !(i.location_id && descendantIds(locationFilter, data.locations).has(i.location_id))) return false;
    if (unitFilter !== "all" && i.unit_id !== unitFilter) return false;
    return true;
  });

  const openForm = (item?: Item) => {
    setError(null);
    setEditing(item ?? {});
    setForm(item ? {
      item_type: item.item_type, code: item.code, serial_number: item.serial_number ?? "",
      name: item.name, category_id: item.category_id ?? "", location_id: item.location_id ?? "",
      unit_id: item.unit_id ?? "", condition: item.condition, status: item.status,
      purchase_price: String(item.purchase_price), salvage_value: String(item.salvage_value),
      useful_life_months: item.useful_life_months ? String(item.useful_life_months) : "",
      purchase_date: item.purchase_date ?? "", warranty_end_date: item.warranty_end_date ?? "",
      min_stock: String(item.min_stock), notes: item.notes,
    } : { ...blank, unit_id: data.units[0]?.id ?? "", location_id: data.locations[0]?.id ?? "", category_id: data.categories[0]?.id ?? "" });
  };

  const submit = async () => {
    setBusy(true); setError(null);
    const err = await saveItem({
      ...(editing?.id ? { id: editing.id } : {}),
      item_type: form.item_type, code: form.code.trim(), name: form.name.trim(),
      serial_number: form.serial_number.trim() || null,
      category_id: form.category_id || null, location_id: form.location_id || null,
      unit_id: form.unit_id || null, condition: form.condition, status: form.status,
      purchase_price: Number(form.purchase_price) || 0,
      salvage_value: Number(form.salvage_value) || 0,
      useful_life_months: form.useful_life_months ? Number(form.useful_life_months) : null,
      purchase_date: form.purchase_date || null, warranty_end_date: form.warranty_end_date || null,
      min_stock: Number(form.min_stock) || 0, notes: form.notes,
    });
    setBusy(false);
    if (err) setError(err); else setEditing(null);
  };

  const unitCode = (id: string | null) => data.units.find((u) => u.id === id)?.code ?? "";

  return (
    <>
      <PageHead title="Barang"
        sub="Aset tetap (per unit, nomor seri) dan barang habis pakai (SKU + stok) dalam satu daftar."
        action={operate ? (
          <button type="button" className={btnPrimary} onClick={() => openForm()}>
            <Plus size={18} aria-hidden /> Tambah barang
          </button>
        ) : <Badge tone="gray">Viewer: hanya lihat + export</Badge>} />

      <section className={`${cardCls} mb-4`} aria-label="Filter barang">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <label className="relative block sm:col-span-2 xl:col-span-1">
            <span className="sr-only">Cari nama, kode, atau nomor seri</span>
            <Search size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-ssr" aria-hidden />
            <input value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama / kode / seri" className={`${inputCls} pl-10`} />
          </label>
          <select aria-label="Filter tipe" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={inputCls}>
            <option value="all">Semua tipe</option>
            <option value="fixed_asset">Aset tetap</option>
            <option value="consumable">Habis pakai</option>
          </select>
          <select aria-label="Filter kategori" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className={inputCls}>
            <option value="all">Semua kategori</option>
            {catOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <select aria-label="Filter lokasi" value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)} className={inputCls}>
            <option value="all">Semua lokasi</option>
            {locOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <select aria-label="Filter satuan" value={unitFilter} onChange={(e) => setUnitFilter(e.target.value)} className={inputCls}>
            <option value="all">Semua satuan</option>
            {data.units.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.code})</option>)}
          </select>
        </div>
        <p className="num mt-3 text-xs text-muted-ssr">Menampilkan {filtered.length} dari {data.items.length} barang.</p>
      </section>

      {filtered.length === 0 ? (
        <Empty title="Tidak ada barang yang cocok" sub="Ubah kata kunci/filter, atau tambah barang baru bila role Anda staff ke atas." />
      ) : (
        <section className="overflow-x-auto rounded-[14px] border border-hairline bg-white" aria-label="Daftar barang">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs tracking-wide text-muted-ssr uppercase">
                <th className="px-4 py-3 font-semibold">Barang</th>
                <th className="px-4 py-3 font-semibold">Tipe</th>
                <th className="px-4 py-3 font-semibold">Lokasi</th>
                <th className="px-4 py-3 font-semibold">Kondisi / Status</th>
                <th className="px-4 py-3 text-right font-semibold">Stok / Nilai buku</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {filtered.map((i) => (
                <tr key={i.id} className="hover:bg-paper">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-ink">{i.name}</p>
                    <p className="num text-xs text-muted-ssr">{i.code}{i.serial_number ? ` · SN ${i.serial_number}` : ""}</p>
                    <p className="text-xs text-muted-ssr">{categoryPath(i.category_id, data.categories)}</p>
                  </td>
                  <td className="px-4 py-3">
                    <Badge tone={i.item_type === "fixed_asset" ? "ink" : "teal"}>
                      {i.item_type === "fixed_asset" ? "Aset tetap" : "Habis pakai"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-muted-ssr">{locationPath(i.location_id, data.locations)}</td>
                  <td className="px-4 py-3">
                    <p>{conditionLabel[i.condition]}</p>
                    <p className="text-xs text-muted-ssr">{statusLabel[i.status]}</p>
                  </td>
                  <td className="num px-4 py-3 text-right">
                    {i.item_type === "consumable" ? (
                      <span className={isLowStock(i) ? "font-bold text-alert" : "font-semibold text-ink"}>
                        {i.current_stock} {unitCode(i.unit_id)}
                        {isLowStock(i) ? <span className="block text-xs font-medium">minimum {i.min_stock}</span> : null}
                      </span>
                    ) : (
                      <span className="font-semibold text-ink">{fmtIDR(bookValue(i))}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button type="button" aria-label={`Detail ${i.name}`} onClick={() => { setDetail(i); setError(null); }}
                        className="flex min-h-11 min-w-11 items-center justify-center rounded-[10px] text-teal-ssr hover:bg-teal-soft">
                        <Eye size={19} />
                      </button>
                      <Link href={`/label?kode=${encodeURIComponent(i.code)}`} aria-label={`Label QR ${i.name}`}
                        className="flex min-h-11 min-w-11 items-center justify-center rounded-[10px] text-teal-ssr hover:bg-teal-soft">
                        <QrCode size={19} />
                      </Link>
                      {operate ? (
                        <>
                          <button type="button" aria-label={`Ubah ${i.name}`} onClick={() => openForm(i)}
                            className="flex min-h-11 min-w-11 items-center justify-center rounded-[10px] text-ink hover:bg-paper">
                            <Pencil size={19} />
                          </button>
                          <button type="button" aria-label={`Arsipkan ${i.name}`}
                            onClick={async () => {
                              if (!window.confirm(`Arsipkan ${i.name}? Riwayat transaksi tetap tersimpan.`)) return;
                              const err = await deleteItem(i.id);
                              if (err) window.alert(err);
                            }}
                            className="flex min-h-11 min-w-11 items-center justify-center rounded-[10px] text-alert hover:bg-alert-soft">
                            <Trash size={19} />
                          </button>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {editing !== null ? (
        <Modal wide title={editing.id ? "Ubah barang" : "Tambah barang"} onClose={() => setEditing(null)}>
          <ErrorNote message={error} />
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            <Field label="Tipe">
              <select value={form.item_type} onChange={(e) => setForm({ ...form, item_type: e.target.value as ItemType })} className={inputCls}>
                <option value="fixed_asset">Aset tetap</option>
                <option value="consumable">Habis pakai</option>
              </select>
            </Field>
            <Field label="Kode unik / SKU">
              <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className={inputCls} placeholder="SSR-IT-2026-0001" />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Nama barang">
                <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <Field label="Nomor seri (aset)">
              <input value={form.serial_number} onChange={(e) => setForm({ ...form, serial_number: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Kategori">
              <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className={inputCls}>
                <option value="">- Tanpa kategori -</option>
                {catOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </Field>
            <Field label="Lokasi">
              <select value={form.location_id} onChange={(e) => setForm({ ...form, location_id: e.target.value })} className={inputCls}>
                <option value="">- Tanpa lokasi -</option>
                {locOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </Field>
            <Field label="Satuan">
              <select value={form.unit_id} onChange={(e) => setForm({ ...form, unit_id: e.target.value })} className={inputCls}>
                <option value="">- Tanpa satuan -</option>
                {data.units.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.code})</option>)}
              </select>
            </Field>
            <Field label="Kondisi">
              <select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value as Condition })} className={inputCls}>
                {Object.entries(conditionLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Status">
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ItemStatus })} className={inputCls}>
                {Object.entries(statusLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Harga beli / satuan (Rp)">
              <input type="number" min="0" value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Nilai residu (Rp)">
              <input type="number" min="0" value={form.salvage_value} onChange={(e) => setForm({ ...form, salvage_value: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Umur ekonomis (bulan)">
              <input type="number" min="1" value={form.useful_life_months} onChange={(e) => setForm({ ...form, useful_life_months: e.target.value })} className={inputCls} placeholder="48" />
            </Field>
            <Field label="Stok minimum (habis pakai)">
              <input type="number" min="0" value={form.min_stock} onChange={(e) => setForm({ ...form, min_stock: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Tanggal beli">
              <input type="date" value={form.purchase_date} onChange={(e) => setForm({ ...form, purchase_date: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Garansi sampai">
              <input type="date" value={form.warranty_end_date} onChange={(e) => setForm({ ...form, warranty_end_date: e.target.value })} className={inputCls} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Catatan">
                <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} rows={2} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "Menyimpan..." : "Simpan barang"}</button>
              <button type="button" className={btnGhost} onClick={() => setEditing(null)}>Batal</button>
            </div>
          </form>
        </Modal>
      ) : null}

      {detail ? (
        <Modal wide title={detail.name} onClose={() => setDetail(null)}>
          <ErrorNote message={error} />
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {[
              ["Kode", detail.code],
              ["Nomor seri", detail.serial_number ?? "-"],
              ["Kategori", categoryPath(detail.category_id, data.categories)],
              ["Lokasi", locationPath(detail.location_id, data.locations)],
              ["Kondisi / status", `${conditionLabel[detail.condition]} / ${statusLabel[detail.status]}`],
              ["Harga beli", fmtIDR(detail.purchase_price)],
              ["Nilai buku (garis lurus)", detail.item_type === "fixed_asset" ? fmtIDR(bookValue(detail)) : "-"],
              ["Tanggal beli", fmtDate(detail.purchase_date)],
              ["Garansi sampai", fmtDate(detail.warranty_end_date)],
              ["Stok / minimum", detail.item_type === "consumable" ? `${detail.current_stock} / ${detail.min_stock} ${unitCode(detail.unit_id)}` : "-"],
            ].map(([k, v]) => (
              <div key={k} className="rounded-[10px] bg-paper px-3 py-2.5">
                <dt className="text-xs font-semibold tracking-wide text-muted-ssr uppercase">{k}</dt>
                <dd className="num mt-0.5 font-medium text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {detail.notes ? <p className="mt-3 text-sm text-muted-ssr">{detail.notes}</p> : null}

          <h3 className="mt-6 mb-2 flex items-center gap-2 font-bold text-ink">
            <Wrench size={18} className="text-teal-ssr" aria-hidden /> Maintenance
          </h3>
          {data.maintenance.filter((m) => m.item_id === detail.id).length === 0 ? (
            <p className="text-sm text-muted-ssr">Belum ada catatan maintenance.</p>
          ) : (
            <ul className="divide-y divide-hairline text-sm">
              {data.maintenance.filter((m) => m.item_id === detail.id).map((m) => (
                <li key={m.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                  <span>{fmtDate(m.schedule_date)} · {m.description || "-"} <span className="text-muted-ssr">({m.vendor || "internal"})</span></span>
                  <span className="num font-medium">{fmtIDR(m.cost)} · {m.status}</span>
                </li>
              ))}
            </ul>
          )}
          {operate ? (
            <form className="mt-4 grid gap-3 rounded-[10px] border border-hairline p-3 sm:grid-cols-2"
              onSubmit={async (e) => {
                e.preventDefault(); setError(null);
                const err = await saveMaintenance({
                  item_id: detail.id, schedule_date: maintForm.schedule_date,
                  vendor: maintForm.vendor, cost: Number(maintForm.cost) || 0,
                  description: maintForm.description,
                  interval_months: maintForm.interval_months ? Number(maintForm.interval_months) : null,
                  status: "scheduled",
                });
                if (err) setError(err);
                else setMaintForm({ schedule_date: "", vendor: "", cost: "0", description: "", interval_months: "" });
              }}>
              <Field label="Jadwal maintenance">
                <input type="date" required value={maintForm.schedule_date} onChange={(e) => setMaintForm({ ...maintForm, schedule_date: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Vendor / teknisi">
                <input value={maintForm.vendor} onChange={(e) => setMaintForm({ ...maintForm, vendor: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Biaya (Rp)">
                <input type="number" min="0" value={maintForm.cost} onChange={(e) => setMaintForm({ ...maintForm, cost: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Interval (bulan)">
                <input type="number" min="1" value={maintForm.interval_months} onChange={(e) => setMaintForm({ ...maintForm, interval_months: e.target.value })} className={inputCls} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Deskripsi">
                  <input value={maintForm.description} onChange={(e) => setMaintForm({ ...maintForm, description: e.target.value })} className={inputCls} />
                </Field>
              </div>
              <button type="submit" className={`${btnGhost} sm:col-span-2`}>Jadwalkan maintenance</button>
            </form>
          ) : null}
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href={`/label?kode=${encodeURIComponent(detail.code)}`} className={btnPrimary}>
              <QrCode size={18} aria-hidden /> Label QR
            </Link>
            {operate ? <button type="button" className={btnDanger} onClick={() => setDetail(null)}>Tutup</button> : null}
          </div>
        </Modal>
      ) : null}
    </>
  );
}
