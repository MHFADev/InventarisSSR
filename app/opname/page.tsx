"use client";
import { useState } from "react";
import { Check, ClipboardCheck, Plus } from "@coolicons/react/line/regular";
import { useStore } from "@/lib/store";
import { canApproveOpname, canOperate, fmtDate, locationPath, opnameDiff } from "@/lib/rules";
import { Badge, btnGhost, btnPrimary, cardCls, Empty, ErrorNote, Field, inputCls, Modal, PageHead } from "@/components/ui";

const diffBadge = {
  sesuai: <Badge tone="teal">Sesuai</Badge>,
  kurang: <Badge tone="red">Kurang</Badge>,
  lebih: <Badge tone="amber">Lebih</Badge>,
  "belum-dihitung": <Badge tone="gray">Belum dihitung</Badge>,
} as const;
const statusBadge = (s: string) =>
  s === "approved" ? <Badge tone="teal">Approved</Badge>
    : s === "submitted" ? <Badge tone="amber">Menunggu approve</Badge>
      : s === "cancelled" ? <Badge tone="red">Dibatalkan</Badge>
        : <Badge tone="gray">Draft</Badge>;

export default function OpnamePage() {
  const { data, user, createOpname, updateOpnameEntry, setOpnameStatus, approveOpname } = useStore();
  const operate = user ? canOperate(user.role) : false;
  const approver = user ? canApproveOpname(user.role) : false;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ title: "", locationId: "" });
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [foundLocs, setFoundLocs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const session = data.opnameSessions.find((s) => s.id === selectedId) ?? data.opnameSessions[0];
  const entries = session ? data.opnameEntries.filter((e) => e.session_id === session.id) : [];
  const itemOf = (id: string) => data.items.find((i) => i.id === id);
  const countedCount = entries.filter((e) => e.counted_qty !== null).length;
  const diffCount = entries.filter((e) => e.counted_qty !== null && e.counted_qty !== e.expected_qty).length;
  const editable = operate && session && session.status !== "approved" && session.status !== "cancelled";

  const run = async (fn: () => Promise<string | null>, ok: string) => {
    setBusy(true); setError(null); setNotice(null);
    const err = await fn();
    setBusy(false);
    if (err) setError(err); else setNotice(ok);
  };

  return (
    <>
      <PageHead title="Stock opname"
        sub="Buat sesi per lokasi, hitung fisik, lihat selisih. Penyesuaian stok hanya berlaku setelah admin/owner approve."
        action={operate ? (
          <button type="button" className={btnPrimary} onClick={() => { setError(null); setShowCreate(true); }}>
            <Plus size={18} aria-hidden /> Sesi opname baru
          </button>
        ) : <Badge tone="gray">Viewer: hanya lihat + export</Badge>} />
      <ErrorNote message={error} />
      {notice ? (
        <div role="status" className="mb-4 rounded-[10px] border-l-4 border-teal-ssr bg-teal-soft px-4 py-3 text-sm font-medium text-teal-dark">{notice}</div>
      ) : null}

      {data.opnameSessions.length === 0 ? (
        <Empty title="Belum ada sesi opname" sub="Buat sesi pertama untuk menghitung fisik per lokasi." />
      ) : (
        <div className="grid min-w-0 gap-4 lg:grid-cols-3">
          <section className={cardCls} aria-label="Daftar sesi opname">
            <h2 className="mb-3 font-bold text-ink">Sesi</h2>
            <ul className="space-y-2">
              {data.opnameSessions.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => { setSelectedId(s.id); setCounts({}); setFoundLocs({}); }}
                    className={`min-h-11 w-full rounded-[10px] border px-3 py-2.5 text-left transition ${
                      session?.id === s.id ? "border-teal-ssr bg-teal-soft" : "border-hairline bg-white hover:bg-paper"}`}>
                    <span className="block truncate text-sm font-semibold text-ink">{s.title}</span>
                    <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-ssr">
                      {statusBadge(s.status)}
                      {fmtDate(s.created_at)} · {s.location_id ? locationPath(s.location_id, data.locations) : "Semua lokasi"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className={`${cardCls} lg:col-span-2`} aria-label="Detail sesi opname">
            {session ? (
              <>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 font-bold text-ink">
                      <ClipboardCheck size={20} className="text-teal-ssr" aria-hidden /> {session.title}
                    </h2>
                    <p className="num mt-1 text-sm text-muted-ssr">
                      Terhitung {countedCount}/{entries.length} · selisih {diffCount} baris
                      {session.approved_at ? ` · approved ${fmtDate(session.approved_at)}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {editable && session.status === "draft" ? (
                      <button type="button" disabled={busy} className={btnGhost}
                        onClick={() => void run(() => setOpnameStatus(session.id, "submitted"), "Sesi diajukan untuk approve.")}>
                        Ajukan approve
                      </button>
                    ) : null}
                    {approver && session.status !== "approved" && session.status !== "cancelled" ? (
                      <button type="button" disabled={busy} className={btnPrimary}
                        onClick={() => {
                          if (!window.confirm("Approve opname? Selisih habis pakai akan menyesuaikan stok dan tercatat di jurnal.")) return;
                          void run(() => approveOpname(session.id), "Opname di-approve, stok disesuaikan.");
                        }}>
                        <Check size={17} aria-hidden /> Approve + sesuaikan stok
                      </button>
                    ) : null}
                    {operate && session.status !== "approved" && !approver ? (
                      <Badge tone="amber">Approve: admin/owner</Badge>
                    ) : null}
                  </div>
                </div>

                {entries.length === 0 ? <Empty title="Sesi kosong" /> : (
                  <div className="max-w-full overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-sm">
                      <thead>
                        <tr className="border-b border-hairline text-xs tracking-wide text-muted-ssr uppercase">
                          <th className="py-2.5 pr-3 font-semibold">Barang</th>
                          <th className="py-2.5 pr-3 text-right font-semibold">Sistem</th>
                          <th className="py-2.5 pr-3 font-semibold">Hitung fisik</th>
                          <th className="py-2.5 pr-3 font-semibold">Ditemukan di</th>
                          <th className="py-2.5 font-semibold">Selisih</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline">
                        {entries.map((e) => {
                          const item = itemOf(e.item_id);
                          const localCount = counts[e.id] ?? (e.counted_qty === null ? "" : String(e.counted_qty));
                          const parsed = localCount === "" ? null : Number(localCount);
                          const wrongLoc = e.found_location_id && item?.location_id && e.found_location_id !== item.location_id;
                          return (
                            <tr key={e.id}>
                              <td className="py-3 pr-3">
                                <p className="font-semibold text-ink">{item?.name ?? e.item_id}</p>
                                <p className="num text-xs text-muted-ssr">{item?.code} · {locationPath(item?.location_id ?? null, data.locations)}</p>
                              </td>
                              <td className="num py-3 pr-3 text-right font-semibold">{e.expected_qty}</td>
                              <td className="py-3 pr-3">
                                <input type="number" min="0" step="1" disabled={!editable}
                                  aria-label={`Hitung fisik ${item?.name ?? ""}`}
                                  value={localCount}
                                  onChange={(ev) => setCounts({ ...counts, [e.id]: ev.target.value })}
                                  onBlur={() => {
                                    if (!editable) return;
                                    const value = localCount === "" ? null : Number(localCount);
                                    if (value !== e.counted_qty)
                                      void run(() => updateOpnameEntry(e.id, value, foundLocs[e.id] ?? e.found_location_id), "Hitungan tersimpan.");
                                  }}
                                  className="num min-h-11 w-24 rounded-[10px] border border-hairline px-3 py-2 disabled:bg-paper" />
                              </td>
                              <td className="py-3 pr-3">
                                <select disabled={!editable} aria-label={`Lokasi ditemukan ${item?.name ?? ""}`}
                                  value={foundLocs[e.id] ?? e.found_location_id ?? ""}
                                  onChange={(ev) => {
                                    setFoundLocs({ ...foundLocs, [e.id]: ev.target.value });
                                    void run(() => updateOpnameEntry(e.id, parsed, ev.target.value || null), "Lokasi ditemukan tersimpan.");
                                  }}
                                  className="min-h-11 max-w-44 rounded-[10px] border border-hairline bg-white px-2 py-2 text-sm disabled:bg-paper">
                                  <option value="">Sesuai sistem</option>
                                  {data.locations.map((l) => <option key={l.id} value={l.id}>{locationPath(l.id, data.locations)}</option>)}
                                </select>
                                {wrongLoc ? <span className="mt-1 block"><Badge tone="amber">Salah lokasi</Badge></span> : null}
                              </td>
                              <td className="py-3">
                                {diffBadge[opnameDiff(e.expected_qty, parsed)]}
                                {parsed !== null && parsed !== e.expected_qty ? (
                                  <span className="num ml-2 text-xs font-semibold text-muted-ssr">
                                    {parsed - e.expected_qty > 0 ? "+" : ""}{parsed - e.expected_qty}
                                  </span>
                                ) : null}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : <Empty title="Pilih sesi" />}
          </section>
        </div>
      )}

      {showCreate ? (
        <Modal title="Sesi opname baru" onClose={() => setShowCreate(false)}>
          <ErrorNote message={error} />
          <form className="grid min-w-0 gap-4" onSubmit={async (e) => {
            e.preventDefault();
            await run(() => createOpname(form.title.trim(), form.locationId || null), "Sesi opname dibuat dari snapshot stok saat ini.");
            setShowCreate(false);
          }}>
            <Field label="Judul sesi">
              <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
                className={inputCls} placeholder="Opname Gudang Utama — Desember 2026" />
            </Field>
            <Field label="Cakupan lokasi">
              <select value={form.locationId} onChange={(e) => setForm({ ...form, locationId: e.target.value })} className={inputCls}>
                <option value="">Semua lokasi</option>
                {data.locations.map((l) => <option key={l.id} value={l.id}>{locationPath(l.id, data.locations)}</option>)}
              </select>
            </Field>
            <p className="text-sm text-muted-ssr">
              Snapshot jumlah sistem diambil sekarang. Aset tetap dihitung 1 per unit.
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "Membuat..." : "Buat sesi"}</button>
              <button type="button" className={btnGhost} onClick={() => setShowCreate(false)}>Batal</button>
            </div>
          </form>
        </Modal>
      ) : null}
    </>
  );
}
