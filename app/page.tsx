"use client";
import Link from "next/link";
import { useMemo } from "react";
import {
  Archive, ClipboardCheck, Package, TriangleWarning, Warehouse, Wrench,
} from "@coolicons/react/duotone/regular";
import { useStore } from "@/lib/store";
import { bookValue, fmtDate, fmtIDR, fmtNum, isLowStock, isOverdue, locationPath } from "@/lib/rules";
import { Badge, cardCls, Empty, PageHead } from "@/components/ui";

export default function DashboardPage() {
  const { data, mode } = useStore();
  const now = new Date();
  const expiryDays = Number((data.settings.alerts as { expiry_warning_days?: number } | undefined)?.expiry_warning_days ?? 30);
  const maintDays = Number((data.settings.alerts as { maintenance_warning_days?: number } | undefined)?.maintenance_warning_days ?? 14);

  const assets = data.items.filter((i) => i.item_type === "fixed_asset");
  const consumables = data.items.filter((i) => i.item_type === "consumable");
  const lowStock = consumables.filter(isLowStock);
  const overdue = data.loans.filter((l) => isOverdue(l, now));
  const activeLoans = data.loans.filter((l) => l.status === "active");
  const bookTotal = assets.reduce((s, i) => s + bookValue(i, now), 0);
  const stockValue = consumables.reduce((s, i) => s + i.current_stock * i.purchase_price, 0);
  const expiring = data.batches.filter((b) => b.expiry_date && b.qty_cached > 0 &&
    (new Date(b.expiry_date).getTime() - now.getTime()) / 86400000 <= expiryDays);
  const maintDue = data.maintenance.filter((m) =>
    (m.status === "scheduled" || m.status === "in_progress") &&
    (new Date(m.schedule_date).getTime() - now.getTime()) / 86400000 <= maintDays);

  const trend = useMemo(() => {
    const days: { label: string; inQty: number; outQty: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const moves = data.movements.filter((m) => m.created_at.slice(0, 10) === key);
      days.push({
        label: new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short" }).format(d),
        inQty: moves.filter((m) => m.qty_delta > 0 && m.movement_type === "in").reduce((s, m) => s + m.qty_delta, 0),
        outQty: moves.filter((m) => m.movement_type === "out").reduce((s, m) => s + Math.abs(m.qty_delta), 0),
      });
    }
    return days;
  }, [data.movements]);
  const trendMax = Math.max(1, ...trend.flatMap((t) => [t.inQty, t.outQty]));
  const itemName = (id: string) => data.items.find((i) => i.id === id)?.name ?? id;

  const kpis = [
    { label: "Aset tetap", value: fmtNum(assets.length), sub: `Nilai buku ${fmtIDR(bookTotal)}`, Icon: Package, href: "/barang" },
    { label: "SKU habis pakai", value: fmtNum(consumables.length), sub: `Nilai stok ${fmtIDR(stockValue)}`, Icon: Warehouse, href: "/stok" },
    { label: "Pinjaman aktif", value: fmtNum(activeLoans.length), sub: overdue.length ? `${overdue.length} terlambat` : "Tidak ada yang terlambat", Icon: Archive, href: "/pinjam", alert: overdue.length > 0 },
    { label: "Stok menipis", value: fmtNum(lowStock.length), sub: lowStock.length ? "Di bawah/sama minimum" : "Semua di atas minimum", Icon: TriangleWarning, href: "/stok", alert: lowStock.length > 0 },
  ];

  return (
    <>
      <PageHead title="Dashboard"
        sub={mode === "demo"
          ? "Ringkasan data contoh demo. Angka dihitung dari data yang sedang tampil, bukan statistik karangan."
          : "Ringkasan inventaris Politeknik SSR dari database."} />

      <section aria-label="Indikator utama" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {kpis.map(({ label, value, sub, Icon, href, alert }) => (
          <Link key={label} href={href} className={`${cardCls} block transition hover:border-teal-ssr`}>
            <span className={`mb-3 flex h-10 w-10 items-center justify-center rounded-[10px] ${alert ? "bg-alert-soft text-alert" : "bg-teal-soft text-teal-ssr"}`}>
              <Icon size={22} aria-hidden />
            </span>
            <p className="text-xs font-semibold tracking-wide text-muted-ssr uppercase">{label}</p>
            <p className={`kpi-num mt-1 text-3xl font-bold ${alert ? "text-alert" : "text-ink"}`}>{value}</p>
            <p className="num mt-1 text-xs text-muted-ssr">{sub}</p>
          </Link>
        ))}
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <section className={`${cardCls} lg:col-span-2`} aria-label="Tren pergerakan stok 14 hari">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-ink">Pergerakan stok 14 hari</h2>
            <div className="flex gap-3 text-xs font-medium text-muted-ssr">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-teal-ssr" /> Masuk</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-amber-ssr" /> Keluar</span>
            </div>
          </div>
          {data.movements.length === 0 ? (
            <Empty title="Belum ada pergerakan stok" sub="Catat stok masuk/keluar di menu Stok, tren akan muncul di sini." />
          ) : (
            <div className="flex h-44 items-end gap-1 sm:gap-2" role="img"
              aria-label={`Tren masuk keluar 14 hari, maksimum ${trendMax} per hari`}>
              {trend.map((t) => (
                <div key={t.label} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                  <div className="flex h-36 w-full items-end justify-center gap-0.5">
                    <div title={`${t.label} masuk ${t.inQty}`} className="w-2 rounded-t bg-teal-ssr sm:w-3"
                      style={{ height: `${Math.max(t.inQty ? 6 : 0, (t.inQty / trendMax) * 100)}%` }} />
                    <div title={`${t.label} keluar ${t.outQty}`} className="w-2 rounded-t bg-amber-ssr sm:w-3"
                      style={{ height: `${Math.max(t.outQty ? 6 : 0, (t.outQty / trendMax) * 100)}%` }} />
                  </div>
                  <span className="hidden w-full truncate text-center text-[10px] text-muted-ssr md:block">{t.label}</span>
                </div>
              ))}
            </div>
          )}
          <p className="num mt-3 text-xs text-muted-ssr">
            Total tercatat: masuk {fmtNum(trend.reduce((s, t) => s + t.inQty, 0))} · keluar {fmtNum(trend.reduce((s, t) => s + t.outQty, 0))}
          </p>
        </section>

        <section className={cardCls} aria-label="Peringatan">
          <h2 className="mb-3 flex items-center gap-2 font-bold text-ink">
            <TriangleWarning size={20} className="text-alert" aria-hidden /> Perlu perhatian
          </h2>
          {overdue.length + lowStock.length + expiring.length + maintDue.length === 0 ? (
            <p className="text-sm text-muted-ssr">Tidak ada peringatan saat ini.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {overdue.map((l) => (
                <li key={l.id} className="rounded-[10px] border-l-4 border-alert bg-alert-soft px-3 py-2.5">
                  <Link href="/pinjam" className="font-semibold text-alert hover:underline">
                    Pinjaman terlambat: {itemName(l.item_id)}
                  </Link>
                  <p className="text-xs text-alert/80">{l.borrower_name} · jatuh tempo {fmtDate(l.due_at)}</p>
                </li>
              ))}
              {lowStock.map((i) => (
                <li key={i.id} className="rounded-[10px] border-l-4 border-alert bg-alert-soft px-3 py-2.5">
                  <Link href="/stok" className="font-semibold text-alert hover:underline">Stok menipis: {i.name}</Link>
                  <p className="num text-xs text-alert/80">Sisa {i.current_stock}, minimum {i.min_stock} · {locationPath(i.location_id, data.locations)}</p>
                </li>
              ))}
              {expiring.map((b) => (
                <li key={b.id} className="rounded-[10px] border-l-4 border-amber-ssr bg-amber-soft px-3 py-2.5">
                  <p className="font-semibold text-amber-ssr">Batch mendekati kedaluwarsa: {itemName(b.item_id)}</p>
                  <p className="num text-xs text-amber-ssr/90">{b.batch_code} · sisa {b.qty_cached} · kedaluwarsa {fmtDate(b.expiry_date)}</p>
                </li>
              ))}
              {maintDue.map((m) => (
                <li key={m.id} className="rounded-[10px] border-l-4 border-amber-ssr bg-amber-soft px-3 py-2.5">
                  <p className="flex items-center gap-1.5 font-semibold text-amber-ssr">
                    <Wrench size={16} aria-hidden /> Maintenance: {itemName(m.item_id)}
                  </p>
                  <p className="text-xs text-amber-ssr/90">Jadwal {fmtDate(m.schedule_date)} · {m.description}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className={`${cardCls} mt-4`} aria-label="Pergerakan terakhir">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-bold text-ink">
            <ClipboardCheck size={20} className="text-teal-ssr" aria-hidden /> Pergerakan terakhir
          </h2>
          <Link href="/stok" className="text-sm font-semibold text-teal-ssr hover:underline">Lihat stok</Link>
        </div>
        {data.movements.length === 0 ? (
          <Empty title="Belum ada transaksi" />
        ) : (
          <ul className="divide-y divide-hairline">
            {data.movements.slice(0, 6).map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{itemName(m.item_id)}</p>
                  <p className="text-xs text-muted-ssr">{fmtDate(m.created_at)} · {m.ref_doc || m.notes || "-"}</p>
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
    </>
  );
}
