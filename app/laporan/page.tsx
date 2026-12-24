"use client";
import { useMemo, useState } from "react";
import { Download, FileSpreadsheet, FileText, Printer } from "@coolicons/react/line/regular";
import { useStore } from "@/lib/store";
import { bookValue, categoryPath, fmtDate, fmtIDR, locationPath } from "@/lib/rules";
import { conditionLabel, statusLabel } from "@/lib/types";
import { exportCSV, exportXLSX, type Row } from "@/lib/export";
import { btnGhost, btnPrimary, cardCls, Empty, PageHead } from "@/components/ui";

type ReportKind = "aset" | "stok" | "mutasi" | "pinjam" | "opname" | "maintenance" | "depresiasi";
const REPORTS: { kind: ReportKind; label: string; desc: string }[] = [
  { kind: "aset", label: "Daftar aset tetap", desc: "Kode, seri, lokasi, kondisi, nilai buku." },
  { kind: "stok", label: "Stok habis pakai", desc: "SKU, stok, minimum, nilai stok." },
  { kind: "mutasi", label: "Kartu stok & mutasi", desc: "Jurnal masuk/keluar/transfer/penyesuaian." },
  { kind: "pinjam", label: "Peminjaman", desc: "Peminjam, jatuh tempo, status kembali." },
  { kind: "opname", label: "Hasil opname", desc: "Sesi, sistem vs hitung fisik, selisih." },
  { kind: "maintenance", label: "Maintenance", desc: "Jadwal, vendor, biaya, status." },
  { kind: "depresiasi", label: "Rekap depresiasi", desc: "Harga, residu, umur, nilai buku garis lurus." },
];

export default function LaporanPage() {
  const { data, user, mode } = useStore();
  const [kind, setKind] = useState<ReportKind>("aset");
  const itemOf = (id: string) => data.items.find((i) => i.id === id);
  const unitCode = (id: string | null) => data.units.find((u) => u.id === id)?.code ?? "";

  const rows: Row[] = useMemo(() => {
    switch (kind) {
      case "aset":
        return data.items.filter((i) => i.item_type === "fixed_asset").map((i) => ({
          Kode: i.code, Nama: i.name, "Nomor seri": i.serial_number ?? "-",
          Kategori: categoryPath(i.category_id, data.categories),
          Lokasi: locationPath(i.location_id, data.locations),
          Kondisi: conditionLabel[i.condition], Status: statusLabel[i.status],
          "Harga beli": i.purchase_price, "Nilai buku": bookValue(i),
          "Tanggal beli": i.purchase_date ?? "-", Garansi: i.warranty_end_date ?? "-",
        }));
      case "stok":
        return data.items.filter((i) => i.item_type === "consumable").map((i) => ({
          SKU: i.code, Nama: i.name,
          Kategori: categoryPath(i.category_id, data.categories),
          Lokasi: locationPath(i.location_id, data.locations),
          Stok: i.current_stock, Satuan: unitCode(i.unit_id), Minimum: i.min_stock,
          "Harga satuan": i.purchase_price, "Nilai stok": i.current_stock * i.purchase_price,
          Keterangan: i.current_stock <= i.min_stock ? "Stok menipis" : "Aman",
        }));
      case "mutasi":
        return data.movements.map((m) => ({
          Tanggal: fmtDate(m.created_at), Barang: itemOf(m.item_id)?.name ?? m.item_id,
          Kode: itemOf(m.item_id)?.code ?? "-", Jenis: m.movement_type, Qty: m.qty_delta,
          Referensi: m.ref_doc || "-", Catatan: m.notes || "-",
        }));
      case "pinjam":
        return data.loans.map((l) => ({
          Barang: itemOf(l.item_id)?.name ?? l.item_id, Kode: itemOf(l.item_id)?.code ?? "-",
          Peminjam: l.borrower_name, Unit: l.borrower_unit || "-", Kontak: l.borrower_contact || "-",
          Pinjam: fmtDate(l.checkout_at), "Jatuh tempo": fmtDate(l.due_at),
          Kembali: l.checkin_at ? fmtDate(l.checkin_at) : "-",
          Status: l.status, "Kondisi kembali": l.checkin_condition ?? "-",
        }));
      case "opname":
        return data.opnameEntries.map((e) => {
          const s = data.opnameSessions.find((x) => x.id === e.session_id);
          return {
            Sesi: s?.title ?? e.session_id, Status: s?.status ?? "-",
            Barang: itemOf(e.item_id)?.name ?? e.item_id, Kode: itemOf(e.item_id)?.code ?? "-",
            Sistem: e.expected_qty, "Hitung fisik": e.counted_qty ?? "-",
            Selisih: e.counted_qty === null ? "-" : e.counted_qty - e.expected_qty,
          };
        });
      case "maintenance":
        return data.maintenance.map((m) => ({
          Barang: itemOf(m.item_id)?.name ?? m.item_id, Kode: itemOf(m.item_id)?.code ?? "-",
          Jadwal: m.schedule_date, Selesai: m.completed_date ?? "-",
          Vendor: m.vendor || "-", Biaya: m.cost, Status: m.status, Deskripsi: m.description,
        }));
      case "depresiasi":
        return data.items.filter((i) => i.item_type === "fixed_asset").map((i) => ({
          Kode: i.code, Nama: i.name, "Harga perolehan": i.purchase_price,
          "Nilai residu": i.salvage_value, "Umur (bulan)": i.useful_life_months ?? "-",
          "Penyusutan/bulan": i.useful_life_months
            ? Math.round((i.purchase_price - i.salvage_value) / i.useful_life_months) : "-",
          "Nilai buku": bookValue(i),
          "Akumulasi penyusutan": i.purchase_price - bookValue(i),
        }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, data]);

  const stamp = new Date().toISOString().slice(0, 10);
  const headers = rows.length ? Object.keys(rows[0]) : [];
  const active = REPORTS.find((r) => r.kind === kind)!;

  return (
    <>
      <div className="no-print">
        <PageHead title="Laporan & export"
          sub="Semua role termasuk viewer boleh export. CSV/Excel dibuat di browser; PDF lewat cetak browser dengan kop instansi." />
        <div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" role="tablist" aria-label="Jenis laporan">
          {REPORTS.map((r) => (
            <button key={r.kind} type="button" role="tab" aria-selected={kind === r.kind}
              onClick={() => setKind(r.kind)}
              className={`min-h-11 rounded-[12px] border p-3.5 text-left transition ${
                kind === r.kind ? "border-teal-ssr bg-teal-soft" : "border-hairline bg-white hover:border-teal-ssr"}`}>
              <span className="block text-sm font-bold text-ink">{r.label}</span>
              <span className="mt-0.5 block text-xs text-muted-ssr">{r.desc}</span>
            </button>
          ))}
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          <button type="button" className={btnGhost} disabled={rows.length === 0}
            onClick={() => exportCSV(rows, `inventaris-ssr-${kind}-${stamp}.csv`)}>
            <Download size={17} aria-hidden /> Export CSV
          </button>
          <button type="button" className={btnGhost} disabled={rows.length === 0}
            onClick={() => void exportXLSX([{ name: active.label, rows }], `inventaris-ssr-${kind}-${stamp}.xlsx`)}>
            <FileSpreadsheet size={17} aria-hidden /> Export Excel (.xlsx)
          </button>
          <button type="button" className={btnPrimary} disabled={rows.length === 0} onClick={() => window.print()}>
            <Printer size={17} aria-hidden /> Cetak / PDF
          </button>
        </div>
      </div>

      <section className="print-area rounded-[14px] border border-hairline bg-white p-4 sm:p-6" aria-label={`Laporan ${active.label}`}>
        <header className="mb-4 border-b-2 border-ink pb-3 text-center">
          <p className="text-lg font-bold tracking-tight text-ink">POLITEKNIK SSR</p>
          <p className="font-semibold text-ink">Laporan {active.label}</p>
          <p className="num mt-1 text-xs text-muted-ssr">
            Dicetak {fmtDate(new Date().toISOString())} oleh {user?.full_name ?? "-"} ({user?.role ?? "-"})
            {mode === "demo" ? " · MODE DEMO — data contoh" : ""}
          </p>
        </header>
        {rows.length === 0 ? (
          <Empty title="Tidak ada data untuk laporan ini" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-hairline text-xs tracking-wide text-muted-ssr uppercase">
                  {headers.map((h) => <th key={h} className="px-3 py-2.5 font-semibold whitespace-nowrap">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {rows.map((r, idx) => (
                  <tr key={idx}>
                    {headers.map((h) => (
                      <td key={h} className="num px-3 py-2.5 whitespace-nowrap">
                        {typeof r[h] === "number" && /harga|nilai|biaya|penyusutan|akumulasi/i.test(h)
                          ? fmtIDR(r[h] as number) : r[h]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="num mt-4 flex items-center gap-2 text-xs text-muted-ssr">
          <FileText size={15} aria-hidden /> Total {rows.length} baris.
        </p>
      </section>
    </>
  );
}
