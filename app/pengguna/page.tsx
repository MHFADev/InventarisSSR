"use client";
import { useState } from "react";
import { Shield, Users } from "@coolicons/react/line/regular";
import { useStore } from "@/lib/store";
import { canManageUser } from "@/lib/rules";
import { roleLabel, type Profile, type Role } from "@/lib/types";
import { Badge, btnPrimary, cardCls, Empty, ErrorNote, Field, inputCls, PageHead } from "@/components/ui";

const roleTone = (r: Role) => (r === "owner" ? "ink" : r === "admin" ? "teal" : r === "staff" ? "amber" : "gray") as
  "ink" | "teal" | "amber" | "gray";

export default function PenggunaPage() {
  const { data, user, mode, updateProfileRole, addProfileAccess, resetProfilePassword } = useStore();
  const [drafts, setDrafts] = useState<Record<string, { role: Role; is_active: boolean }>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<Role>("viewer");
  const [newPassword, setNewPassword] = useState("");
  const [resetDrafts, setResetDrafts] = useState<Record<string, string>>({});
  const [adding, setAdding] = useState(false);
  const actor = user?.role ?? "viewer";
  const canManageAny = actor === "owner" || actor === "admin";

  const draftOf = (p: Profile) => drafts[p.id] ?? { role: p.role, is_active: p.is_active };

  return (
    <>
      <PageHead title="Pengguna & role"
        sub="Owner mengelola semua role. Admin hanya staff/viewer. Staff/viewer tidak bisa mengubah role. Aturan sama ditegakkan API server." />
      <ErrorNote message={error} />
      {notice ? (
        <div role="status" className="mb-4 rounded-[10px] border-l-4 border-teal-ssr bg-teal-soft px-4 py-3 text-sm font-medium text-teal-dark">{notice}</div>
      ) : null}

      <section className={`${cardCls} mb-4`} aria-label="Cara menambah pengguna">
        <h2 className="mb-2 flex items-center gap-2 font-bold text-ink">
          <Users size={20} className="text-teal-ssr" aria-hidden /> Menambah pengguna baru
        </h2>
        {mode === "demo" ? (
          <p className="text-sm text-muted-ssr">
            Mode demo: daftar di bawah adalah akun contoh lokal. Form beri akses
            menambah akun contoh lokal; ubah role di tabel untuk menilai gating,
            atau pakai role switcher di banner atas. Data demo tidak terkirim
            ke mana pun.
          </p>
        ) : (
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-ssr">
            <li>Satu akun bersama PKL + inventaris (tabel <code>users</code>): akun PKL <strong>tidak otomatis</strong> bisa masuk inventaris — akses inventaris diberikan di sini.</li>
            <li>Email yang <strong>sudah punya akun PKL</strong>: cukup isi email + role, kosongkan kata sandi — kata sandi PKL-nya tetap berlaku dan tidak ditimpa. Email <strong>baru</strong>: isi kata sandi awal (minimal 8 karakter) dan sampaikan lewat jalur aman; kata sandi itu juga berlaku untuk PKL.</li>
            <li>Lupa kata sandi: owner/admin meresetnya dari kolom Reset di tabel. Reset mengganti kata sandi bersama (PKL ikut berubah) dan mencabut semua sesi orang itu.</li>
          </ol>
        )}
        {canManageAny ? (
          <form
            className="mt-4 grid gap-3 border-t border-hairline pt-4 sm:grid-cols-[1fr_1fr_1fr_auto_auto] sm:items-end"
            onSubmit={async (e) => {
              e.preventDefault();
              setAdding(true); setError(null); setNotice(null);
              const err = await addProfileAccess(newEmail, newRole, newName, newPassword);
              setAdding(false);
              if (err) setError(err);
              else {
                setNotice(`Akses inventaris ${roleLabel[newRole]} diberikan ke ${newEmail.trim()}.`);
                setNewEmail(""); setNewName(""); setNewRole("viewer"); setNewPassword("");
              }
            }}
          >
            <Field label="Email akun (PKL/inventaris)">
              <input type="email" required value={newEmail} onChange={(e) => setNewEmail(e.target.value)}
                className={inputCls} placeholder="nama@politeknikssr.ac.id" />
            </Field>
            <Field label="Nama (opsional)">
              <input value={newName} onChange={(e) => setNewName(e.target.value)}
                className={inputCls} placeholder="Nama pengguna" />
            </Field>
            <Field label={mode === "demo" ? "Kata sandi awal (demo: bebas)" : "Kata sandi awal"}>
              <input type="password" minLength={mode === "neon" && newPassword ? 8 : undefined}
                autoComplete="new-password" value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)} className={inputCls}
                placeholder="Akun baru: min. 8; akun PKL: kosongkan" />
            </Field>
            <Field label="Role inventaris">
              <select value={newRole} onChange={(e) => setNewRole(e.target.value as Role)} className={inputCls}>
                {(Object.keys(roleLabel) as Role[]).map((r) => (
                  <option key={r} value={r} disabled={!canManageUser(actor, r, r)}>{roleLabel[r]}</option>
                ))}
              </select>
            </Field>
            <button type="submit" disabled={adding} className={btnPrimary}>
              {adding ? "Memberi akses..." : "Beri akses"}
            </button>
          </form>
        ) : (
          <p className="mt-3 text-sm text-muted-ssr">Hanya owner/admin inventaris yang bisa memberi akses ke pengguna lain.</p>
        )}
      </section>

      {data.profiles.length === 0 ? (
        <Empty title="Belum ada pengguna" />
      ) : (
        <section className="overflow-x-auto rounded-[14px] border border-hairline bg-white" aria-label="Daftar pengguna">
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs tracking-wide text-muted-ssr uppercase">
                <th className="px-4 py-3 font-semibold">Pengguna</th>
                <th className="px-4 py-3 font-semibold">Role saat ini</th>
                <th className="px-4 py-3 font-semibold">Ubah role</th>
                <th className="px-4 py-3 font-semibold">Aktif</th>
                <th className="px-4 py-3 font-semibold">Reset kata sandi</th>
                    <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {data.profiles.map((p) => {
                const draft = draftOf(p);
                const allowed = canManageAny && canManageUser(actor, p.role, draft.role);
                const changed = draft.role !== p.role || draft.is_active !== p.is_active;
                return (
                  <tr key={p.id} className="hover:bg-paper">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">
                        {p.full_name || p.email}
                        {user?.id === p.id ? <span className="ml-2"><Badge tone="teal">Anda</Badge></span> : null}
                      </p>
                      <p className="text-xs text-muted-ssr">{p.email}</p>
                    </td>
                    <td className="px-4 py-3"><Badge tone={roleTone(p.role)}>{roleLabel[p.role]}</Badge></td>
                    <td className="px-4 py-3">
                      <select aria-label={`Role ${p.email}`} disabled={!canManageAny || !canManageUser(actor, p.role, p.role)}
                        value={draft.role}
                        onChange={(e) => setDrafts({ ...drafts, [p.id]: { ...draft, role: e.target.value as Role } })}
                        className="min-h-11 rounded-[10px] border border-hairline bg-white px-3 py-2 text-sm font-semibold disabled:bg-paper disabled:text-muted-ssr">
                        {(Object.keys(roleLabel) as Role[]).map((r) => (
                          <option key={r} value={r} disabled={!canManageUser(actor, p.role, r)}>
                            {roleLabel[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <label className="flex min-h-11 items-center gap-2">
                        <input type="checkbox" disabled={!canManageAny || !canManageUser(actor, p.role, p.role)}
                          checked={draft.is_active}
                          onChange={(e) => setDrafts({ ...drafts, [p.id]: { ...draft, is_active: e.target.checked } })}
                          className="h-5 w-5 accent-[#0f766e]" />
                        <span className="text-sm">{draft.is_active ? "Aktif" : "Nonaktif"}</span>
                      </label>
                    </td>
                    <td className="px-4 py-3">
                      {mode === "neon" && canManageAny && canManageUser(actor, p.role, p.role) ? (
                        <span className="flex items-center gap-2">
                          <input type="password" aria-label={`Kata sandi baru ${p.email}`}
                            autoComplete="new-password" placeholder="Baru (min. 8)"
                            value={resetDrafts[p.id] ?? ""}
                            onChange={(e) => setResetDrafts({ ...resetDrafts, [p.id]: e.target.value })}
                            className="min-h-11 w-36 rounded-[10px] border border-hairline bg-white px-3 py-2 text-sm" />
                          <button type="button" disabled={(resetDrafts[p.id] ?? "").length < 8 || busyId === p.id}
                            className={btnPrimary}
                            onClick={async () => {
                              setBusyId(p.id); setError(null); setNotice(null);
                              const err = await resetProfilePassword(p.id, resetDrafts[p.id]);
                              setBusyId(null);
                              if (err) setError(err);
                              else { setNotice(`Kata sandi bersama ${p.email} direset (PKL ikut berubah); semua sesinya dicabut.`); setResetDrafts({ ...resetDrafts, [p.id]: "" }); }
                            }}>
                            Reset
                          </button>
                        </span>
                      ) : <span className="text-xs text-muted-ssr">-</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canManageAny ? (
                        <button type="button" disabled={!allowed || !changed || busyId === p.id}
                          className={btnPrimary}
                          onClick={async () => {
                            setBusyId(p.id); setError(null); setNotice(null);
                            const err = await updateProfileRole(p.id, draft.role, draft.is_active);
                            setBusyId(null);
                            if (err) setError(err);
                            else setNotice(`Role ${p.email} diperbarui menjadi ${roleLabel[draft.role]}.`);
                          }}>
                          {busyId === p.id ? "Menyimpan..." : "Simpan"}
                        </button>
                      ) : <span className="text-xs text-muted-ssr">-</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <section className={`${cardCls} mt-4`} aria-label="Matriks akses role">
        <h2 className="mb-3 flex items-center gap-2 font-bold text-ink">
          <Shield size={20} className="text-teal-ssr" aria-hidden /> Matriks akses
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead>
              <tr className="border-b border-hairline text-xs tracking-wide text-muted-ssr uppercase">
                <th className="py-2.5 pr-3 font-semibold">Kemampuan</th>
                {(Object.keys(roleLabel) as Role[]).map((r) => (
                  <th key={r} className="py-2.5 pr-3 font-semibold">{roleLabel[r]}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {[
                ["Lihat + export laporan", true, true, true, true],
                ["CRUD barang/master, stok, pinjam, opname hitung", true, true, true, false],
                ["Approve opname", true, true, false, false],
                ["Audit log", true, true, false, false],
                ["Setting + master data", true, true, false, false],
                ["Kelola user staff/viewer", true, true, false, false],
                ["Kelola admin/owner", true, false, false, false],
              ].map(([label, ...cells]) => (
                <tr key={label as string}>
                  <td className="py-2.5 pr-3 font-medium">{label}</td>
                  {cells.map((c, i) => (
                    <td key={i} className={`py-2.5 pr-3 font-semibold ${c ? "text-teal-ssr" : "text-muted-ssr"}`}>
                      {c ? "Ya" : "Tidak"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
