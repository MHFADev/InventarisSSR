# INSTRUKSI-EDIT — Inventaris SSR Web (untuk AI editor)

Baca file ini sebelum mengubah apa pun. Setelah edit, WAJIB tambah entri
di `CHANGELOG-EDIT.md` dan jalankan checklist verifikasi di bawah.

## Stack tetap (jangan ganti tanpa izin pemilik)

- Next.js App Router + TypeScript strict + Tailwind CSS v4 (`@theme` di
  `app/globals.css`). Bukan Pages Router, bukan CSS-in-JS.
- `@coolicons/react` **pin 5.6.0**: Duotone (`@coolicons/react/duotone/regular`)
  untuk nav/stat, Line (`@coolicons/react/line/regular`) untuk aksi.
  Import named per ikon dari entry style itu (package tidak punya subpath
  per-ikon; jangan import dari `@coolicons/react/dynamic`/`meta`).
  Cek nama ikon ada di package sebelum pakai (mis. `TriangleWarning`,
  bukan `AlertTriangle`; `Undo`, bukan `RotateCcw`).
- Data: API server sendiri di `lib/server/` (`pg` 8.23.1 pin exact) di atas
  Postgres Neon + store lokal demo. `qrcode`, `html5-qrcode` (dynamic
  import saja), `xlsx` (dynamic import saja). Tidak ada Supabase client.

## Arsitektur yang harus dijaga

- `lib/store.tsx` satu-satunya pintu data klien. Setiap mutasi punya dua
  jalur: demo (state + localStorage) dan Neon (POST `/api/mutations` lalu
  refetch `/api/data`). Fitur baru wajib jalan di **kedua** mode.
- `lib/rules.ts` aturan murni bersama (role, stok, checkout, opname,
  depresiasi) + `tests/rules.test.ts`. Aturan baru masuk sini + test,
  jangan duplikasi logika di halaman.
- Mode ditentukan server: `DATABASE_URL` kosong = demo. Banner demo +
  label "data contoh" tidak boleh dihapus/disamarkan.
- Server: `lib/server/access.ts` matriks role (pengganti RLS),
  `auth.ts` bcrypt (sama PKL; scrypt lama hanya diverifikasi) + sesi cookie/Bearer di tabel `sessions` bersama, `service.ts` semua mutasi +
  transaksi atomik stok/pinjam/opname (FOR UPDATE) + audit se-transaksi.
  Otorisasi TIDAK boleh hanya di UI. `current_stock` tidak pernah ditulis
  dari edit barang. `password_hash` tidak pernah keluar respons/audit.
- Skema `../neon/0001_inventaris_neon.sql` subset kanonis final persis
  induk: `users` (tanpa full_name/google_sub) + `sessions` (app eksplisit
  tanpa default, revoke=revoked_at) + `oauth_accounts`/
  `password_reset_tokens`/`login_attempts` + tabel `inv_*`;
  `inv_profiles` tanpa email. Login cek users lalu inv_profiles
  (tanpa inv_profiles = ditolak) + catat login_attempts/lockout.
  Owner pertama `scripts/create-owner.mjs` (transaksional users+inv_profiles),
  berikutnya menu Pengguna: email baru = users+inv_profiles + kata sandi
  awal; email akun PKL yang ada = inv_profiles saja, password tidak ditimpa.
  Reset/ganti kata sandi menulis users (PKL ikut berubah) + cabut semua sesi.
- Role: owner > admin > staff > viewer. Viewer hanya lihat + export.
  Admin hanya kelola staff/viewer. UI gating cermin matriks server.
- Android memakai `/api/auth/login`, `/api/mobile/bootstrap`,
  `/api/mobile/outbox` (idempoten per entry_id). Ubah kontrak = ubah dua sisi + test.

## Aturan produk & desain

- Brand Politeknik SSR. Sidebar gelap teal-ink `#0B1F1C`, konten terang,
  aksen teal `#0F766E`, alert merah, amber peringatan. Jangan brand
  WattVision, jangan gradient/glass/emoji dekorasi/stat karangan.
- Kartu radius 14px hairline, spacing kelipatan 8pt, KPI angka mono
  tabular (`.kpi-num`), target sentuh ≥44px (`min-h-11`).
- Responsive 360–1280 nol overflow horizontal halaman (tabel boleh
  scroll di dalam kartunya). Skeleton loading, empty state jujur.
- Bahasa UI: Indonesia. Angka uang `fmtIDR`, tanggal `fmtDate` dari
  `lib/rules.ts`.
- `DATABASE_URL` rahasia server penuh: jangan `NEXT_PUBLIC_`, jangan commit.

## Checklist sebelum menyatakan selesai

1. `npm run typecheck` hijau.
2. `npm test` hijau (tambah test bila aturan berubah).
3. `npm run build` hijau.
4. Buka mode demo: login tiap role (switcher banner), cek gating viewer
   (tidak ada tombol mutasi), stok keluar melebihi stok ditolak,
   pinjam→kembali, opname hitung→approve (admin), label QR tampil,
   export CSV/Excel jalan.
5. Cek lebar 375 dan 1280: tidak ada overflow horizontal, bottom nav
   mobile tidak menutupi konten.
6. Tulis entri `CHANGELOG-EDIT.md`: tanggal, ringkasan, file diubah,
   bukti verifikasi (perintah + hasil), batas yang belum teruji.
