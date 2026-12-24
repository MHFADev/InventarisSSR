"use client";
import { useState } from "react";
import { History, Shield } from "@coolicons/react/line/regular";
import { useStore } from "@/lib/store";
import { canViewAudit, fmtDateTime } from "@/lib/rules";
import { Badge, cardCls, Empty, inputCls, PageHead } from "@/components/ui";

export default function AuditPage() {
  const { data, user, mode } = useStore();
  const [actionFilter, setActionFilter] = useState("all");
  const [entityFilter, setEntityFilter] = useState("all");
  const [userFilter, setUserFilter] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  if (user && !canViewAudit(user.role)) {
    return (
      <>
        <PageHead title="Audit log" />
        <Empty title="Audit log hanya untuk admin/owner"
          sub="Di mode Neon, API server juga menolak baca audit untuk staff/viewer." />
      </>
    );
  }

  const actions = [...new Set(data.audit.map((a) => a.action))].sort();
  const entities = [...new Set(data.audit.map((a) => a.entity_type))].sort();
  const nameOf = (id: string | null) =>
    data.profiles.find((p) => p.id === id)?.full_name ?? id ?? "sistem";
  const filtered = data.audit.filter((a) => {
    if (actionFilter !== "all" && a.action !== actionFilter) return false;
    if (entityFilter !== "all" && a.entity_type !== entityFilter) return false;
    if (userFilter !== "all" && a.user_id !== userFilter) return false;
    if (from && a.created_at.slice(0, 10) < from) return false;
    if (to && a.created_at.slice(0, 10) > to) return false;
    return true;
  });

  return (
    <>
      <PageHead title="Audit log"
        sub={`Jejak perubahan append-only: siapa, kapan, entitas apa.${mode === "demo" ? " Mode demo mencatat aksi lokal di browser ini." : " Ditulis server dalam transaksi yang sama, append-only di database."}`} />
      <section className={`${cardCls} mb-4`} aria-label="Filter audit">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <select aria-label="Filter aksi" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} className={inputCls}>
            <option value="all">Semua aksi</option>
            {actions.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <select aria-label="Filter entitas" value={entityFilter} onChange={(e) => setEntityFilter(e.target.value)} className={inputCls}>
            <option value="all">Semua entitas</option>
            {entities.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <select aria-label="Filter pengguna" value={userFilter} onChange={(e) => setUserFilter(e.target.value)} className={inputCls}>
            <option value="all">Semua pengguna</option>
            {data.profiles.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select>
          <label className="block">
            <span className="sr-only">Dari tanggal</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className="sr-only">Sampai tanggal</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          </label>
        </div>
        <p className="num mt-3 text-xs text-muted-ssr">Menampilkan {filtered.length} dari {data.audit.length} entri.</p>
      </section>

      {filtered.length === 0 ? (
        <Empty title="Tidak ada entri audit yang cocok" />
      ) : (
        <section className="overflow-x-auto rounded-[14px] border border-hairline bg-white" aria-label="Daftar audit log">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs tracking-wide text-muted-ssr uppercase">
                <th className="px-4 py-3 font-semibold">Waktu</th>
                <th className="px-4 py-3 font-semibold">Pengguna</th>
                <th className="px-4 py-3 font-semibold">Aksi</th>
                <th className="px-4 py-3 font-semibold">Entitas</th>
                <th className="px-4 py-3 font-semibold">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {filtered.slice(0, 200).map((a) => (
                <tr key={a.id} className="hover:bg-paper">
                  <td className="num px-4 py-3 whitespace-nowrap">{fmtDateTime(a.created_at)}</td>
                  <td className="px-4 py-3 font-medium">{nameOf(a.user_id)}</td>
                  <td className="px-4 py-3"><Badge tone="ink">{a.action}</Badge></td>
                  <td className="px-4 py-3">
                    {a.entity_type}
                    <span className="num block max-w-44 truncate text-xs text-muted-ssr">{a.entity_id}</span>
                  </td>
                  <td className="max-w-72 px-4 py-3">
                    <details>
                      <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 font-semibold text-teal-ssr">
                        <History size={15} aria-hidden /> Before / after
                      </summary>
                      <pre className="mt-2 max-h-48 overflow-auto rounded-[8px] bg-ink p-3 text-[11px] whitespace-pre-wrap text-white">
                        {JSON.stringify({ before: a.before_json, after: a.after_json }, null, 2)}
                      </pre>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <p className="mt-4 flex items-center gap-2 text-xs text-muted-ssr">
        <Shield size={15} aria-hidden /> Tabel audit_logs append-only di database (trigger menolak update/delete).
      </p>
    </>
  );
}
