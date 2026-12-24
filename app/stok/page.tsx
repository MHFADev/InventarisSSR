"use client";
import { useState } from "react";
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, TriangleWarning } from "@coolicons/react/line/regular";
import { useStore } from "@/lib/store";
import { canOperate, fmtDate, fmtIDR, isLowStock, locationPath } from "@/lib/rules";
import { Badge, btnGhost, btnPrimary, cardCls, Empty, ErrorNote, Field, inputCls, Modal, PageHead } from "@/components/ui";

type Action = { kind: "in" | "out" | "transfer"; itemId: string } | null;

export default function StokPage() {
  const { data, user, stockIn, stockOut, transfer } = useStore();
  const operate = user ? canOperate(user.role) : false;
  const consumables = data.items.filter((i) => i.item_type === "consumable");
  const [action, setAction] = useState<Action>(null);
  const [form, setForm] = useState({ qty: "1", batch: "", expiry: "", ref: "", notes: "", toLocation: "" });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const itemName = (id: string) => data.items.find((i) => i.id === id)?.name ?? id;
  const unitCode = (id: string | null) => data.units.find((u) => u.id === id)?.code ?? "";
  const actionItem = action ? data.items.find((i) => i.id === action.itemId) : undefined;

  const submit = async () => {
    if (!action) return;
    setBusy(true); setError(null); setNotice(null);
    const qty = Number(form.qty);
    const err = action.kind === "in"
      ? await stockIn(action.itemId, qty, form.batch, form.expiry, form.ref, form.notes)
      : action.kind === "out"
        ? await stockOut(action.itemId, qty, form.ref, form.notes)
        : await transfer(action.itemId, form.toLocation, form.notes);
    setBusy(false);
    if (err) setError(err);
    else {
      setNotice(action.kind === "in" ? "Stok masuk tercatat." : action.kind === "out" ? "Stok keluar tercatat." : "Transfer lokasi tercatat.");
      setAction(null);
      setForm({ qty: "1", batch: "", expiry: "", ref: "", notes: "", toLocation: "" });
    }
  };

  return (
    <>
      <PageHead title="Stok habis pakai"
        sub="Stok masuk/keluar tercatat sebagai jurnal append-only. Keluar melebihi stok tersedia ditolak. Batch diambil FEFO (kedaluwarsa terdekat dulu)."
        action={operate ? undefined : <Badge tone="gray">Viewer: hanya lihat + export</Badge>} />
      <ErrorNote message={error && !action ? error : null} />
      {notice ? (
        <div role="status" className="mb-4 rounded-[10px] border-l-4 border-teal-ssr bg-teal-soft px-4 py-3 text-sm font-medium text-teal-dark">{notice}</div>
      ) : null}

      {consumables.length === 0 ? (
        <Empty title="Belum ada barang habis pakai" sub="Tambahkan di menu Barang dengan tipe Habis pakai." />
      ) : (
        <section className="overflow-x-auto rounded-[14px] border border-hairline bg-white" aria-label="Stok barang habis pakai">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs tracking-wide text-muted-ssr uppercase">
                <th className="px-4 py-3 font-semibold">Barang</th>
                <th className="px-4 py-3 font-semibold">Lokasi</th>
                <th className="px-4 py-3 text-right font-semibold">Stok</th>
                <th className="px-4 py-3 text-right font-semibold">Nilai stok</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {consumables.map((i) => {
                const batches = data.batches.filter((b) => b.item_id === i.id && b.qty_cached > 0);
                return (
                  <tr key={i.id} className="hover:bg-paper">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">{i.name}</p>
                      <p className="num text-xs text-muted-ssr">{i.code}</p>
                      {batches.length ? (
                        <p className="num mt-1 text-xs text-muted-ssr">
                          {batches.map((b) => `${b.batch_code}: ${b.qty_cached}${b.expiry_date ? ` (exp ${fmtDate(b.expiry_date)})` : ""}`).join(" · ")}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-muted-ssr">{locationPath(i.location_id, data.locations)}</td>
                    <td className="num px-4 py-3 text-right">
                      <span className={isLowStock(i) ? "font-bold text-alert" : "font-semibold text-ink"}>
                        {i.current_stock} {unitCode(i.unit_id)}
                      </span>
                      <span className="block text-xs text-muted-ssr">minimum {i.min_stock}</span>
                      {isLowStock(i) ? (
                        <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-alert">
                          <TriangleWarning size={14} aria-hidden /> Stok menipis
                        </span>
                      ) : null}
                    </td>
                    <td className="num px-4 py-3 text-right font-medium">{fmtIDR(i.current_stock * i.purchase_price)}</td>
                    <td className="px-4 py-3">
                      {operate ? (
                        <div className="flex justify-end gap-1">
                          <button type="button" onClick={() => { setAction({ kind: "in", itemId: i.id }); setError(null); }}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] px-3 text-sm font-semibold text-teal-ssr hover:bg-teal-soft">
                            <ArrowDownToLine size={17} aria-hidden /> Masuk
                          </button>
                          <button type="button" onClick={() => { setAction({ kind: "out", itemId: i.id }); setError(null); }}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] px-3 text-sm font-semibold text-amber-ssr hover:bg-amber-soft">
                            <ArrowUpFromLine size={17} aria-hidden /> Keluar
                          </button>
                          <button type="button" onClick={() => { setAction({ kind: "transfer", itemId: i.id }); setForm((f) => ({ ...f, toLocation: data.locations.find((l) => l.id !== i.location_id)?.id ?? "" })); setError(null); }}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] px-3 text-sm font-semibold text-ink hover:bg-paper">
                            <ArrowLeftRight size={17} aria-hidden /> Transfer
                          </button>
                        </div>
                      ) : <span className="text-xs text-muted-ssr">-</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <section className={`${cardCls} mt-4`} aria-label="Jurnal pergerakan stok">
        <h2 className="mb-3 font-bold text-ink">Jurnal pergerakan (append-only)</h2>
        {data.movements.length === 0 ? <Empty title="Belum ada pergerakan" /> : (
          <ul className="divide-y divide-hairline text-sm">
            {data.movements.slice(0, 30).map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{itemName(m.item_id)}</p>
                  <p className="text-xs text-muted-ssr">
                    {fmtDate(m.created_at)}{m.ref_doc ? ` · ${m.ref_doc}` : ""}{m.notes ? ` · ${m.notes}` : ""}
                    {m.movement_type === "transfer" ? ` · ${locationPath(m.from_location_id ?? null, data.locations)} → ${locationPath(m.to_location_id ?? null, data.locations)}` : ""}
                  </p>
                </div>
                <Badge tone={m.movement_type === "in" ? "teal" : m.movement_type === "out" ? "amber" : "gray"}>
                  {m.movement_type === "in" ? "Masuk" : m.movement_type === "out" ? "Keluar" : m.movement_type === "transfer" ? "Transfer" : "Penyesuaian"}
                  {" "}<span className="num">{m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta}</span>
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </section>

      {action && actionItem ? (
        <Modal title={`${action.kind === "in" ? "Stok masuk" : action.kind === "out" ? "Stok keluar" : "Transfer lokasi"} — ${actionItem.name}`}
          onClose={() => setAction(null)}>
          <ErrorNote message={error} />
          <p className="num mb-4 text-sm text-muted-ssr">
            Stok saat ini {actionItem.current_stock} {unitCode(actionItem.unit_id)} · {locationPath(actionItem.location_id, data.locations)}
          </p>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
            {action.kind !== "transfer" ? (
              <Field label="Qty">
                <input type="number" min="1" step="1" required value={form.qty}
                  onChange={(e) => setForm({ ...form, qty: e.target.value })} className={inputCls} />
              </Field>
            ) : (
              <Field label="Lokasi tujuan">
                <select required value={form.toLocation} onChange={(e) => setForm({ ...form, toLocation: e.target.value })} className={inputCls}>
                  {data.locations.map((l) => <option key={l.id} value={l.id}>{locationPath(l.id, data.locations)}</option>)}
                </select>
              </Field>
            )}
            {action.kind === "in" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Kode batch (opsional)">
                  <input value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })} className={inputCls} placeholder="B-2026-12" />
                </Field>
                <Field label="Kedaluwarsa batch">
                  <input type="date" value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })} className={inputCls} />
                </Field>
              </div>
            ) : null}
            {action.kind !== "transfer" ? (
              <Field label="Referensi dokumen">
                <input value={form.ref} onChange={(e) => setForm({ ...form, ref: e.target.value })} className={inputCls} placeholder="PO / nota / surat jalan" />
              </Field>
            ) : null}
            <Field label="Catatan">
              <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} rows={2} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "Menyimpan..." : "Catat transaksi"}</button>
              <button type="button" className={btnGhost} onClick={() => setAction(null)}>Batal</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}
