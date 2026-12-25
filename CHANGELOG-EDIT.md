# CHANGELOG-EDIT — Inventaris SSR Web

## 2026-12-24 — Gabung project Supabase PKL (prefix inv_)

Ringkasan:
- Database tidak lagi project terpisah: inventaris gabung ke project
  Supabase PKL yang sama. Semua objek inventaris berprefix `inv_`
  (13 tabel termasuk `inv_maintenance_records`, fungsi/RPC/trigger/
  policy/index `inv_*`) lewat migrasi baru
  `../supabase/migrations/0002_inventaris_gabung_pkl_inv.sql`.
  `0001_inventaris_ssr.sql` superseded, jangan dijalankan di project PKL
  (menimpa `profiles`/`app_settings`/`current_role`/`handle_new_user` PKL).
- Migrasi 0002 idempotent: cek tabrakan tabel/fungsi lama non-`inv_`
  di awal, tidak menyentuh objek PKL, verifikasi akhir satu query
  (tabel `inv_*` + RLS + policy + trigger PKL utuh).
- Akses inventaris eksplisit, tidak otomatis dari akun PKL: owner pertama
  lewat `../supabase/bootstrap-owner.sql` (placeholder
  `GANTI_EMAIL_OWNER`, guard placeholder/email Auth/owner sudah ada),
  user berikutnya diberi akses owner/admin dari menu Pengguna (form baru
  "Beri akses", RPC `inv_admin_create_profile_by_email`; varian per-UUID
  `inv_admin_create_profile`). Tanpa `inv_profiles` aktif, login
  inventaris ditolak dengan pesan jelas + sesi diputus.
- Web: semua `.from()`/`.rpc()` memakai nama `inv_*`; env
  `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` sama persis
  dengan web PKL (`.env.example` + README); mode demo tetap.
- `../supabase/seed-demo.sql` disesuaikan ke tabel `inv_*`.

File: `web/lib/store.tsx`, `web/lib/demo-data.ts`,
`web/app/pengguna/page.tsx`, `web/app/login/page.tsx`,
`web/app/pengaturan/page.tsx`, `web/.env.example`, `web/README.md`,
`web/INSTRUKSI-EDIT.md`, `../supabase/migrations/0002_inventaris_gabung_pkl_inv.sql`,
`../supabase/bootstrap-owner.sql`, `../supabase/README.md`,
`../supabase/seed-demo.sql`, `../screenshot-demo-pengguna-375.png`.

Bukti verifikasi:
- Postgres embedded (stub auth + objek PKL profiles/app_settings/classes/
  current_role/handle_new_user+trigger): 0002 dijalankan 2x idempotent,
  13 tabel `inv_*` RLS aktif, 43 policy, objek PKL utuh; bootstrap
  placeholder/email-asing/owner-kedua ditolak, owner pertama sukses;
  user PKL saja ditolak RLS+RPC; owner/admin memberi akses (admin hanya
  staff/viewer); staff `inv_stock_in/out/transfer`, loan
  checkout/checkin, admin approve opname; viewer read-only; user Auth
  baru hanya dapat profil PKL, bukan `inv_profiles`; seed-demo jalan.
  23/23 check lulus. Guard tabrakan diuji terpisah: tabel lama `items`
  membuat migrasi berhenti sebelum membuat objek apa pun.
- `npm run typecheck` hijau; `npm test` vitest 10/10; `npm run build`
  hijau (11 route).
- Screenshot demo 375 menu Pengguna (form beri akses dipakai, notice
  sukses, overflow horizontal 0, nol console/page error):
  `../screenshot-demo-pengguna-375.png`.

Belum teruji:
- Project Supabase PKL live sungguhan: migrasi 0002 + bootstrap belum
  dijalankan ke sana (menunggu persetujuan deploy), login email asli +
  RLS lewat PostgREST belum dibuktikan di project live.
- Android belum sinkron dengan skema `inv_`: insert REST langsung ke
  `inv_stock_movements`/`inv_loans` ditolak RLS (hanya RPC), dan payload
  kolom Android berbeda dari skema (detail di laporan; utang jalur
  Android, jangan klaim sinkron pasti jalan).

## 2026-12-24 — v1 awal (web + SQL)

Ringkasan:
- Web Next.js App Router TS Tailwind: login, dashboard KPI/alert/tren
  14 hari, barang CRUD cari/filter kategori-lokasi-satuan berjenjang,
  stok masuk/keluar/transfer + alert minimum + batch FEFO, pinjam/
  kembali + overdue + BAST cetak, opname sesi/hitung/selisih/approve
  admin, label QR tampil/cetak + scan kamera (html5-qrcode dynamic) +
  input manual/USB scanner, laporan 7 jenis export CSV/Excel/PDF-print,
  audit log filter, pengguna & role + matriks akses, pengaturan +
  master lokasi/kategori/satuan.
- Mode Demo Lokal berlabel jelas (data contoh, localStorage, role
  switcher owner/admin/staff/viewer) + mode Supabase via env
  `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY`
  (auth email, supabase-js, RLS, RPC atomik).
- SQL di `../supabase/`: migrasi idempotent project baru (profiles,
  locations, categories, units, items, item_batches, stock_movements
  append-only, loans, maintenance_records, opname_sessions/entries,
  audit_logs append-only + trigger, app_settings), RLS semua tabel
  (viewer select saja; staff CRUD operasional; admin kelola
  staff/viewer + setting; owner penuh), RPC stok in/out/transfer,
  checkout/checkin, approve opname, panduan setup + owner pertama.

File: seluruh `web/app`, `web/components`, `web/lib`, `web/tests`,
`../supabase/migrations/0001_inventaris_ssr.sql`, `../supabase/README.md`,
`../supabase/seed-demo.sql`.

Bukti verifikasi:
- `npx tsc --noEmit` hijau.
- `npm test` — vitest 10/10 lulus (role, stok, checkout, overdue,
  opname, depresiasi, hierarki).
- `npm run build` hijau (Next 16.5.3, 11 route statis).
- Playwright (harness sementara, sudah dihapus): login demo owner,
  screenshot dashboard/barang/pinjam/pengguna di 375 + 1280,
  overflow horizontal 0px semua halaman, tombol mutasi tidak ada
  untuk viewer, nol console/page error.

Belum teruji:
- Supabase asli (project baru belum dibuat): migrasi, RLS, RPC, dan
  login email belum dijalankan ke database sungguhan.
- Kamera scan di HP fisik/HTTPS, cetak label printer thermal,
  deploy Vercel + subdomain inventaris.

## 2026-12-24 — Migrasi Neon (salinan inventaris-neon, web 1.1.0)

Supabase client/RPC/RLS diganti API server sendiri di atas Postgres Neon:
`lib/server/` (db pg 8.23.1 pin exact, auth scrypt + sesi cookie/Bearer,
matriks role pengganti RLS, transaksi SQL atomik stok in/out/transfer,
pinjam/kembali, approve opname, audit se-transaksi), route `/api/auth/*`,
`/api/data`, `/api/mutations`, `/api/mobile/bootstrap|outbox` (Android,
idempoten per entry_id), skema `../neon/0001_inventaris_neon.sql`,
`scripts/create-owner.mjs`. Menu Pengguna kini membuat akun + kata sandi
awal dan reset kata sandi; Pengaturan ada ganti kata sandi sendiri.
Mode demo lokal berlabel tetap (DATABASE_URL kosong). Perbaikan ikut:
`current_stock` tidak bisa ditulis lewat edit barang; stok awal barang
baru tercatat movement; approve opname mengurangi batch FEFO.

Bukti: `npm run typecheck` hijau; `npm test` 23/23 (10 aturan lama +
13 harness server pg-mem: matriks, auth, FEFO, pinjam, opname, outbox
idempoten); `npm run build` hijau (9 route API dynamic + halaman statis);
smoke `next start` mode demo: /api/health + /api/auth/me = demo,
/login 200, login server 503 berlabel demo.

Belum teruji: Neon asli (URI tidak tersedia) — migrasi SQL termasuk
trigger plpgsql, login/data/mutasi ke database sungguhan, deploy.

## 2026-12-24 — Rekonsiliasi kontrak kanonis final (induk/PKL/inventaris)
- `../neon/0001_inventaris_neon.sql`: `users` persis induk TANPA
  full_name/google_sub (full_name di inv_profiles, subject Google di
  oauth_accounts), `sessions` persis induk (app NOT NULL check
  pkl/inventaris TANPA default, revoked_at/ip/user_agent), tambah
  `oauth_accounts`/`password_reset_tokens`/`login_attempts` persis
  induk, `inv_profiles` tanpa email. Blok rekonsiliasi bentuk subset
  lama di tempat; tabel sesi bentuk lama hanya direkonsiliasi induk.
- `lib/server/auth.ts`: probe kolom app dihapus — app='inventaris'
  selalu eksplisit + difilter, logout/revoke = `revoked_at` bukan
  delete (sama PKL), login mencatat login_attempts + lockout
  10x/15mnt + last_login_at, cek users.is_active/locked_until.
  Buat/reset/ganti password menulis password_algo='bcrypt' +
  must_reset_password=false (+ reset lockout). create-owner sama.
- Android/API tidak berubah: APK tidak di-build ulang, vc tetap.
- Verifikasi: npm test 30/30, typecheck + build hijau, PGlite subset
  sendiri + campur induk/PKL urutan apa pun kolom persis. Belum
  deploy, belum Neon asli.

- Style disamakan web PKL: token teal/ink/paper/hairline, sidebar putih aktif pill teal-soft, Duotone Round, login terang, fix overflow HP opname/pengaturan.

- Login Google GIS pola PKL: verifikasi ID token server (JWKS/aud/nonce), hanya email ber-inv_profiles aktif yang masuk, relink oauth_accounts, fallback email tetap.

- Env Google Client ID terpasang, redeploy.

- Token app sekali pakai untuk APK: POST /api/auth/app-token (sesi web) + /api/auth/app-exchange (tukar atomik, sesi 2 menit jadi sesi 7 hari, tanpa skema baru); login ?app=1 redirect deep link inventaris://auth. Test 35/35.
