"use client";
import { useState } from "react";
import { Archive, Plus, Printer, Undo, TriangleWarning } from "@coolicons/react/line/regular";
import { useStore } from "@/lib/store";
import { canOperate, fmtDate, isOverdue } from "@/lib/rules";
import { conditionLabel, type Condition, type Loan } from "@/lib/types";
import { Badge, btnGhost, btnPrimary, cardCls, Empty, ErrorNote, Field, inputCls, Modal, PageHead } from "@/components/ui";

export default function PinjamPage() {
  const { data, user, checkout, checkin } = useStore();
  const operate = user ? canOperate(user.role) : false;
  const available = data.items.filter((i) => i.item_type === "fixed_asset" && i.status === "available");
  const [showCheckout, setShowCheckout] = useState(false);
  const [returning, setReturning] = useState<Loan | null>(null);
  const [bast, setBast] = useState<Loan | null>(null);
  const [form, setForm] = useState({ itemId: "", name: "", contact: "", unit: "", due: "", notes: "" });
  const [returnForm, setReturnForm] = useState({ condition: "good" as Condition, notes: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const itemOf = (id: string) => data.items.find((i) => i.id === id);
  const active = data.loans.filter((l) => l.status === "active");
  const history = data.loans.filter((l) => l.status !== "active");

  const loanRow = (l: Loan) => {
    const item = itemOf(l.item_id);
    const overdue = isOverdue(l);
    return (
      <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
        <div className="min-w-0">
          <p className="font-semibold text-ink">{item?.name ?? l.item_id}</p>
          <p className="num text-xs text-muted-ssr">{item?.code}</p>
          <p className="mt-1 text-sm text-muted-ssr">
            {l.borrower_name}{l.borrower_unit ? ` · ${l.borrower_unit}` : ""}
            {l.borrower_contact && l.borrower_contact !== "-" ? ` · ${l.borrower_contact}` : ""}
          </p>
          <p className="num text-xs text-muted-ssr">
            Pinjam {fmtDate(l.checkout_at)} · jatuh tempo {fmtDate(l.due_at)}
            {l.checkin_at ? ` · kembali ${fmtDate(l.checkin_at)} (${conditionLabel[l.checkin_condition ?? ""] ?? l.checkin_condition})` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {l.status === "active" ? (
            overdue
              ? <Badge tone="red"><TriangleWarning size={14} aria-hidden /> Terlambat</Badge>
              : <Badge tone="amber">Dipinjam</Badge>
          ) : l.status === "lost" ? <Badge tone="red">Hilang</Badge> : <Badge tone="teal">Kembali</Badge>}
          <button type="button" className={btnGhost} onClick={() => setBast(l)}>
            <Printer size={17} aria-hidden /> BAST
          </button>
          {operate && l.status === "active" ? (
            <button type="button" className={btnPrimary}
              onClick={() => { setReturning(l); setReturnForm({ condition: "good", notes: "" }); setError(null); }}>
              <Undo size={17} aria-hidden /> Kembalikan
            </button>
          ) : null}
        </div>
      </li>
    );
  };

  return (
    <>
      <PageHead title="Peminjaman aset"
        sub="Check-out mengubah status aset menjadi Dipinjam; check-in mencatat kondisi kembali. Pinjaman lewat jatuh tempo ditandai terlambat."
        action={operate ? (
          <button type="button" className={btnPrimary} disabled={available.length === 0}
            onClick={() => {
              const due = new Date(); due.setDate(due.getDate() + 7);
              setForm({ itemId: available[0]?.id ?? "", name: "", contact: "", unit: "", due: due.toISOString().slice(0, 10), notes: "" });
              setError(null); setShowCheckout(true);
            }}>
            <Plus size={18} aria-hidden /> Pinjamkan aset
          </button>
        ) : <Badge tone="gray">Viewer: hanya lihat + export</Badge>} />

      <section className={cardCls} aria-label="Pinjaman aktif">
        <h2 className="mb-1 flex items-center gap-2 font-bold text-ink">
          <Archive size={20} className="text-teal-ssr" aria-hidden /> Aktif ({active.length})
        </h2>
        {active.length === 0
          ? <Empty title="Tidak ada pinjaman aktif" sub={available.length ? "Pinjamkan aset tersedia lewat tombol di atas." : "Tidak ada aset tersedia untuk dipinjam."} />
          : <ul className="divide-y divide-hairline">{active.map(loanRow)}</ul>}
      </section>

      <section className={`${cardCls} mt-4`} aria-label="Riwayat pinjaman">
        <h2 className="mb-1 font-bold text-ink">Riwayat ({history.length})</h2>
        {history.length === 0
          ? <p className="py-3 text-sm text-muted-ssr">Belum ada riwayat pengembalian.</p>
          : <ul className="divide-y divide-hairline">{history.map(loanRow)}</ul>}
      </section>

      {showCheckout ? (
        <Modal title="Pinjamkan aset (check-out)" onClose={() => setShowCheckout(false)}>
          <ErrorNote message={error} />
          <form className="grid gap-4" onSubmit={async (e) => {
            e.preventDefault(); setBusy(true); setError(null);
            const err = await checkout(form.itemId, form.name, form.contact, form.unit,
              new Date(`${form.due}T23:59:59`).toISOString(), form.notes);
            setBusy(false);
            if (err) setError(err); else setShowCheckout(false);
          }}>
            <Field label="Aset tersedia">
              <select required value={form.itemId} onChange={(e) => setForm({ ...form, itemId: e.target.value })} className={inputCls}>
                {available.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.code})</option>)}
              </select>
            </Field>
            <Field label="Nama peminjam">
              <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Kontak">
                <input value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} className={inputCls} placeholder="No. HP / email" />
              </Field>
              <Field label="Unit / ruangan">
                <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className={inputCls} />
              </Field>
            </div>
            <Field label="Tanggal jatuh tempo">
              <input type="date" required value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Catatan serah terima">
              <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} rows={2} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "Menyimpan..." : "Catat peminjaman"}</button>
              <button type="button" className={btnGhost} onClick={() => setShowCheckout(false)}>Batal</button>
            </div>
          </form>
        </Modal>
      ) : null}

      {returning ? (
        <Modal title={`Kembalikan — ${itemOf(returning.item_id)?.name ?? ""}`} onClose={() => setReturning(null)}>
          <ErrorNote message={error} />
          <form className="grid gap-4" onSubmit={async (e) => {
            e.preventDefault(); setBusy(true); setError(null);
            const err = await checkin(returning.id, returnForm.condition, returnForm.notes);
            setBusy(false);
            if (err) setError(err); else setReturning(null);
          }}>
            <p className="text-sm text-muted-ssr">
              Peminjam {returning.borrower_name} · jatuh tempo {fmtDate(returning.due_at)}
              {isOverdue(returning) ? " · terlambat" : ""}
            </p>
            <Field label="Kondisi kembali">
              <select value={returnForm.condition}
                onChange={(e) => setReturnForm({ ...returnForm, condition: e.target.value as Condition })}
                className={inputCls}>
                {Object.entries(conditionLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </Field>
            <Field label="Catatan kerusakan / pengembalian">
              <textarea value={returnForm.notes} onChange={(e) => setReturnForm({ ...returnForm, notes: e.target.value })} className={inputCls} rows={2} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "Menyimpan..." : "Catat pengembalian"}</button>
              <button type="button" className={btnGhost} onClick={() => setReturning(null)}>Batal</button>
            </div>
          </form>
        </Modal>
      ) : null}

      {bast ? (
        <Modal title="Berita Acara Serah Terima (BAST)" onClose={() => setBast(null)}>
          <div className="print-area text-sm text-ink">
            <p className="text-center text-base font-bold">POLITEKNIK SSR</p>
            <p className="text-center font-semibold">Berita Acara Serah Terima Inventaris</p>
            <dl className="mt-5 space-y-2">
              {[
                ["Barang", `${itemOf(bast.item_id)?.name ?? "-"} (${itemOf(bast.item_id)?.code ?? "-"})`],
                ["Nomor seri", itemOf(bast.item_id)?.serial_number ?? "-"],
                ["Peminjam", bast.borrower_name],
                ["Unit", bast.borrower_unit || "-"],
                ["Kontak", bast.borrower_contact || "-"],
                ["Tanggal pinjam", fmtDate(bast.checkout_at)],
                ["Jatuh tempo", fmtDate(bast.due_at)],
                ["Kondisi serah", conditionLabel[bast.checkout_condition] ?? bast.checkout_condition],
                ["Tanggal kembali", bast.checkin_at ? fmtDate(bast.checkin_at) : "Belum kembali"],
                ["Kondisi kembali", bast.checkin_condition ? (conditionLabel[bast.checkin_condition] ?? bast.checkin_condition) : "-"],
                ["Catatan", bast.notes || "-"],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-3 border-b border-hairline pb-2">
                  <dt className="w-36 shrink-0 font-semibold">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-10 grid grid-cols-2 gap-8 text-center">
              <div><p>Petugas inventaris</p><p className="mt-16 border-t border-ink pt-1">( ........................ )</p></div>
              <div><p>Peminjam</p><p className="mt-16 border-t border-ink pt-1">{bast.borrower_name}</p></div>
            </div>
          </div>
          <div className="no-print mt-6 flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} onClick={() => window.print()}>
              <Printer size={17} aria-hidden /> Cetak / simpan PDF
            </button>
            <button type="button" className={btnGhost} onClick={() => setBast(null)}>Tutup</button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
