# Panduan Deploy KaelNichijou ke Supabase + Vercel

Dokumen ini memandu langkah lengkap untuk menjalankan **Cloud Sync (Supabase)** dan menghosting PWA **KaelNichijou** di **Vercel**.

---

## Bagian 1 — Siapkan Database & Edge Function di Supabase

1. **Buat proyek baru** di [Supabase Dashboard](https://supabase.com/dashboard) (paket gratis sudah cukup).
2. **Buat tabel & aktifkan RLS**:
   - Buka menu **SQL Editor → New query**.
   - Salin seluruh isi [`supabase/schema.sql`](./supabase/schema.sql) lalu klik **Run**.
   - Ini membuat tabel `sync_records` dan `sync_rate_limits` dengan RLS aktif (tanpa akses langsung dari browser).
3. **Deploy Edge Function `sync`**:
   - Masuk ke folder proyek `kael-nichijou` di terminal, lalu login & hubungkan proyek Supabase:
     ```powershell
     npx supabase login
     npx supabase link --project-ref <PROJECT_REF_KAMU>
     npx supabase functions deploy sync --no-verify-jwt
     ```
   - *(Flag `--no-verify-jwt` dan [`supabase/config.toml`](./supabase/config.toml) memastikan endpoint dapat dipanggil oleh kunci `anon` / publishable key sementara verifikasi tetap dijaga oleh SHA-256 `vault_hash`, rate limiter, dan service role di dalam fungsi.)*
4. **Catat kredensial proyek** dari **Project Settings → API**:
   - `Project URL` → untuk `VITE_SUPABASE_URL`
   - `anon` / `publishable` key → untuk `VITE_SUPABASE_ANON_KEY`

---

## Bagian 2 — Siapkan Hash Kode Akses Login (Opsional tapi Direkomendasikan)

Agar kode akses loginmu tidak tersimpan sebagai teks biasa di Environment Variables Vercel, buat hash-nya dengan skrip bawaan:

```powershell
node scripts/hash-access-code.mjs "kode-akses-pilihanmu"
```

Salin output `VITE_ACCESS_CODE_HASH=...` yang tercetak untuk dimasukkan ke Vercel pada langkah berikutnya.
*(Jika `VITE_ACCESS_CODE_HASH` & `VITE_ACCESS_CODE` tidak diisi di Vercel, tiap perangkat akan meminta pembuatan kode akses lokal saat pertama kali dibuka.)*

---

## Bagian 3 — Deploy ke Vercel

1. Pastikan folder `kael-nichijou` sudah di-push ke repository GitHub (`.gitignore` sudah mengecualikan `node_modules/`, `dist/`, dan `.env`).
   - Pastikan juga aset ikon `.png` di `public/` sudah dibuat sebelum commit:
     ```powershell
     node scripts/generate-icons.mjs
     ```
2. Buka [Vercel Dashboard](https://vercel.com/new) → **Import Git Repository**.
3. Atur konfigurasi proyek:
   - **Framework Preset:** `Vite`
   - **Root Directory:** pilih `kael-nichijou` *(jika repository berada di folder induk)*
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Tambahkan **Environment Variables** di Vercel:
   - `VITE_SUPABASE_URL` = URL proyek Supabase kamu
   - `VITE_SUPABASE_ANON_KEY` = `anon` / publishable key Supabase kamu
   - `VITE_ACCESS_CODE_HASH` = hasil dari `node scripts/hash-access-code.mjs`
5. Klik **Deploy**. File [`vercel.json`](./vercel.json) sudah mengatur SPA rewrite agar semua rute (`/hari-ini`, `/todo`, `/jadwal`, `/airdrop`, `/evaluasi`, `/statistik`, `/pengaturan`) aman di-refresh, serta mengatur header Service Worker PWA.

---

## Bagian 4 — Cek Setelah Deploy

- [ ] Buka URL Vercel → masukkan kode akses pada layar **Login** dan pastikan berhasil masuk ke `/hari-ini`.
- [ ] Refresh halaman di `/airdrop` atau `/evaluasi` → pastikan tidak muncul `404` dari Vercel.
- [ ] Buka **Pengaturan → Sync dengan kode akses** di laptop & HP, masukkan kode akses brankas yang sama, klik **Sync sekarang**, dan pastikan status berubah menjadi **Tersinkron**.
- [ ] Uji instalasi PWA di browser laptop/HP (*Instal aplikasi / Tambahkan ke Layar Utama*) lalu cek mode offline.
