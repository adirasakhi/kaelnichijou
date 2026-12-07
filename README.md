# KaelNichijou (日常) — PWA Produktivitas, Jadwal Harian & Evaluasi

> *Rancang harimu. Jalani prosesnya. Pahami progresmu.*

**KaelNichijou** adalah Progressive Web App (PWA) **offline-first** yang menggabungkan daftar **To-do**, **template jadwal harian** yang dapat diterapkan ke rentang tanggal (mis. 60 hari), **evaluasi malam hari** dengan *snapshot* riwayat, **statistik & heatmap**, **hari libur & penyesuaian satu hari**, **pengingat browser**, serta **ekspor/impor JSON & CSV** dan fondasi **Cloud Sync opsional via Supabase** menggunakan kode akses.

---

## Fitur Utama

- **Hari Ini (`/hari-ini`)**: Sapaan & tanggal lokal (`Asia/Jakarta`), ringkasan progres, sorotan slot sedang berlangsung / berikutnya, timeline kronologis dengan indikator waktu langsung, penyesuaian khusus hari ini, dan daftar to-do jatuh tempo.
- **To-do (`/todo`)**: Tambah cepat (`N`), cari (`/`), filter (*Hari ini, Mendatang, Semua, Selesai*), prioritas, kategori, soft-delete dengan *undo toast*.
- **Jadwal (`/jadwal`)**:
  - **Rencana**: Terapkan template ke rentang tanggal (mis. 60 hari), dukung template berbeda per hari dalam seminggu, progres `"Hari ke-X dari Y"`, peringatan bentrok antar rencana.
  - **Template hari**: Editor timeline berurutan 24 jam dengan versi `effective_from` agar riwayat lama tetap utuh (bisa menautkan slot ke item Airdrop).
  - **Kalender mingguan**: Grid mingguan per jam (Senin–Minggu) yang responsif.
  - **Libur & pengecualian**: Hari libur tidak dihitung dan tidak memutus streak.
- **Airdrop (`/airdrop`)**: Catat daftar airdrop (*nama, link, jenis, perkiraan tanggal TGE, modal keluar default $0, status, catatan*) dengan tombol buka link cepat serta integrasi ganda ke jadwal (jadwal rutin harian langsung di Airdrop atau sisipkan ke Template / jadwal satu hari) agar muncul di **Hari Ini** dan **Evaluasi**.
- **Login Kode Akses**: Layar kunci kode akses (*kombinasi `.env` `VITE_ACCESS_CODE` / `VITE_ACCESS_CODE_HASH` atau pengaturan kode lokal saat pertama kali dibuka*). Sesi tetap masuk hingga kamu menekan tombol **Kunci / Keluar**.
- **Evaluasi (`/evaluasi`)**: Satu ketukan per slot (*Selesai / Sebagian / Dilewati*), catatan opsional (mendukung huruf Jepang `Noto Sans JP`), durasi aktual opsional, isi susulan hingga 14 hari ke belakang, autosave draft lokal, dan penyimpanan *snapshot*.
- **Statistik (`/statistik`)**: Persentase ketercapaian, streak & ambang batas yang dapat diatur (default 70%), heatmap kalender, grafik batang mingguan (dengan alternatif tabel aksesibel), slot paling sering dilewati, rincian kategori, dan riwayat catatan yang dapat dicari.
- **Pengaturan (`/pengaturan`)**: Tema Gelap (default), Terang, Ikuti sistem; pengingat evaluasi & pra-slot; manajemen kategori; sync opsional dengan kode akses; instalasi PWA; ekspor/impor JSON & CSV.

---

## Menjalankan Proyek Secara Lokal

Pastikan **Node.js 20+** sudah terpasang, lalu jalankan di folder `kael-nichijou`:

```powershell
# 1. Pasang seluruh dependensi
npm install

# 2. Buat aset ikon PWA (.png) di folder public/
node scripts/generate-icons.mjs

# 3. Jalankan unit test domain logic (Vitest)
npm test

# 4. Cek tipe TypeScript & build produksi (beserta Service Worker PWA)
npm run build

# 5. Jalankan server pengembangan / pratinjau lokal
npm run dev
```

---

## Mengaktifkan Cloud Sync Opsional (Supabase)

Aplikasi berjalan **penuh secara lokal (IndexedDB/Dexie)** tanpa akun dan tanpa internet. Jika ingin mengaktifkan sinkronisasi HP ↔ Laptop:

1. Buat proyek gratis di [Supabase](https://supabase.com/).
2. Jalankan SQL di [`supabase/schema.sql`](./supabase/schema.sql) lewat SQL Editor Supabase (RLS aktif tanpa akses langsung anon).
3. Deploy Edge Function di [`supabase/functions/sync/index.ts`](./supabase/functions/sync/index.ts):
   ```powershell
   supabase functions deploy sync
   ```
4. Salin `.env.example` menjadi `.env` dan isi `VITE_SUPABASE_URL` serta `VITE_SUPABASE_ANON_KEY`, lalu rebuild aplikasi.
5. Di halaman **Pengaturan → Sync dengan kode akses**, buat kode akses di perangkat pertama lalu masukkan kode yang sama di perangkat lain.
