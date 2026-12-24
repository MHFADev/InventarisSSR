# Inventaris SSR — Web (Neon)

Web inventaris Politeknik SSR (aset tetap + barang habis pakai): dashboard
KPI/alert/tren, barang CRUD + filter berjenjang, stok masuk/keluar/transfer,
pinjam/kembali + BAST, stock opname + approve, label QR + scan kamera,
laporan CSV/Excel/PDF-print, audit log, pengguna & role, pengaturan +
master data. Sekalian menjadi REST API untuk Android inventaris.

## Dua mode

| Mode | Syarat | Data |
|---|---|---|
| **Demo Lokal** (default) | env server `DATABASE_URL` kosong | Data contoh berlabel jelas, tersimpan di localStorage browser. Role switcher di banner untuk menilai owner/admin/staff/viewer. Semua alur jalan tanpa server. |
| **Neon** | `DATABASE_URL` terisi (server-only) | Postgres Neon lewat API server sendiri (`lib/server/`): auth email+kata sandi bcrypt di `users` bersama PKL + sesi cookie di `sessions` bersama (app='inventaris'), matriks role owner/admin/staff/viewer, stok/pinjam/opname transaksi SQL atomik. Android memakai API yang sama (Bearer token). |

Setup database + owner pertama: lihat `../neon/README.md`
(`neon/0001_inventaris_neon.sql`, lalu `npm run create-owner`).

## Jalankan lokal

```bash
npm install
npm run dev        # http://localhost:3000 (mode demo tanpa DATABASE_URL)
npm test           # aturan murni + harness server pg-mem (alur inti)
npm run typecheck
npm run build
```

## Deploy (subdomain inventaris)

1. Import folder `web/` sebagai project (Root Directory = `web`).
2. Environment Variable: `DATABASE_URL` (connection string Neon pooled).
   Tanpa ini situs tampil Mode Demo — jangan publikasikan demo sebagai data asli.
3. Jalankan skema Neon + buat owner pertama sebelum mengumumkan alamatnya.
4. `DATABASE_URL` adalah rahasia server penuh: jangan `NEXT_PUBLIC_`,
   jangan commit, jangan beri ke Android/klien.

## Stack tetap

Next.js App Router + TypeScript + Tailwind CSS v4, `@coolicons/react`
5.6.0 (pin), `pg` 8.23.1 (pin exact; `@types/pg` + `pg-mem` dev pin),
`qrcode`, `html5-qrcode` (dynamic import), `xlsx` (dynamic import).
Tidak ada Supabase client/anon key lagi.

Detail aturan edit untuk AI editor: `INSTRUKSI-EDIT.md` (dan root proyek).
