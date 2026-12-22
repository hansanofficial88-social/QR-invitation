# PRD: QR Check-in Tamu Undangan (Grand Opening)

Versi 0.1 · 22 Desember 2026 · Status: draf, siap dilanjutkan di Claude Code

## 1. Ringkasan

Web app untuk mendata tamu undangan acara grand opening dan mencatat kehadirannya di pintu masuk lewat QR code. Setiap undangan atau rombongan mendapat satu QR unik. Panitia memindai QR dengan kamera HP. Aplikasi lalu menampilkan nama, jumlah pax, dan meja, dan panitia mengonfirmasi berapa orang yang benar-benar masuk. Rekap kehadiran (pax, reservasi, meja) terlihat langsung oleh semua panitia.

## 2. Masalah

- Buku tamu kertas lambat, antre di pintu, dan susah direkap.
- Panitia tidak tahu secara langsung berapa pax yang sudah datang dibanding yang diundang, dan meja mana yang sudah terisi.
- Undangan bisa dipakai ulang atau diteruskan tanpa terdeteksi.

## 3. Tujuan dan ukuran berhasil

| Tujuan | Ukuran |
|---|---|
| Check-in cepat | Dari scan sampai konfirmasi kurang dari 5 detik per tamu |
| Data akurat | Total pax hadir di rekap sama dengan hitungan manual (selisih 0) |
| Rekap langsung | Semua HP panitia melihat angka yang sama dalam waktu kurang dari 3 detik |
| Mudah dipakai | Panitia baru bisa memakai tanpa pelatihan, cukup dijelaskan 1 menit |

Di luar cakupan (v1): pembayaran, RSVP oleh tamu sendiri, pengiriman WA otomatis, aplikasi native.

## 4. Pengguna

| Peran | Kebutuhan |
|---|---|
| **Admin** (pemilik atau koordinator acara) | Input dan impor daftar tamu, atur meja, unduh atau bagikan QR, lihat rekap, ekspor |
| **Panitia pintu** (1 sampai beberapa HP) | Scan QR, konfirmasi pax, catat walk-in |
| **Tamu** | Menerima QR (WA atau cetak) dan menunjukkannya di pintu |

## 5. Data tamu

Daftar tamu belum ada. Admin akan menginput atau mengimpor sendiri nanti. Setiap baris tamu adalah **satu reservasi** (perorangan atau rombongan).

| Field | Wajib | Contoh | Catatan |
|---|---|---|---|
| Nama tamu / rombongan | Ya | PT Sinar Jaya | |
| Pax | Ya | 8 | Jumlah orang dalam reservasi itu |
| Jumlah meja | Ya | 2 | Bawaan 1 |
| Nomor meja | Tidak | A3, A4 | Bisa lebih dari satu, dipisah koma |
| Kategori | Tidak | VIP / Mitra / Media / Umum | |
| No. WA / kontak | Tidak | 0812… | Untuk membagikan QR |
| Keterangan | Tidak | Datang setelah 19.00 | |
| Kode undangan | Otomatis | K7P2QX | 6 karakter acak, unik, tanpa huruf yang mirip (0/O, 1/I/L) |

Angka ringkasan di dashboard:
- **Total reservasi**: jumlah baris tamu (tidak termasuk walk-in), dan berapa yang sudah check-in
- **Total pax**: pax diundang dibanding pax hadir
- **Total meja**: meja dipesan dibanding meja yang sudah terisi (reservasinya sudah check-in)
- **Walk-in**: jumlah reservasi dan pax tanpa undangan

## 6. Fitur (v1)

### 6.1 Manajemen tamu (admin)
- Tambah satu tamu lewat form.
- **Impor massal** dari CSV atau tempel dari Excel/Google Sheets dengan format `data/tamu-template.csv`. Ada pratinjau, dan baris yang salah ditandai sebelum disimpan.
- Edit dan hapus tamu. Menghapus akan mematikan QR-nya (dengan konfirmasi). **Tamu yang sudah check-in tidak bisa dihapus** (keputusan pemilik, 22 Des 2026); batalkan dulu check-in-nya kalau memang salah input.
- Cari dan filter berdasarkan nama, kategori, meja, dan status hadir.

### 6.2 QR undangan
- Isi QR: `CHK:<KODE>`. Tidak ada data pribadi di dalam QR.
- Kartu QR (PNG, rasio 3:4): nama acara, QR, nama tamu, "8 PAX · Meja A3, A4", kode, dan instruksi singkat.
- Unduh per tamu, dan **lembar cetak** berisi 12 kartu per halaman (A4) untuk dicetak dan digunting.
- Tombol "Bagikan ke WA" berisi teks undangan plus tautan atau gambar kartu (v1 cukup membuka `wa.me` dengan teks; kirim otomatis di luar cakupan).

### 6.3 Scan di pintu (panitia)
- Kamera belakang HP langsung aktif dengan bingkai bidik. Ada bunyi atau getar sebagai umpan balik.
- Cadangan: ketik kode manual, atau ambil foto QR.
- Hasil scan:
  - **Valid**: tampilkan nama, kategori, meja, jatah pax, dan sisa pax. Stepper "orang yang masuk" bawaannya = sisa pax. Lalu tombol **Konfirmasi hadir**.
  - **Sebagian sudah masuk**: tampilkan riwayat ("4 dari 8 pax masuk 18.42"), dan sisanya bisa masuk.
  - **Jatah habis**: peringatan kuning beserta riwayat. Admin bisa memaksa tambah pax (tercatat sebagai kelebihan).
  - **Kode tidak dikenal**: peringatan merah dan tawaran mencatat sebagai walk-in.
- Daftar "baru masuk" (8 terakhir), dan **batalkan** check-in terakhir kalau salah tekan.
- Scan yang sama dalam 4 detik diabaikan supaya tidak tercatat dobel.

### 6.4 Walk-in
- Form cepat: nama, pax, meja (opsional), lalu langsung tercatat hadir, ditandai `walk-in`.

### 6.5 Rekap
- Kartu angka: pax hadir / diundang, reservasi check-in / total, meja terisi / dipesan, walk-in.
- Tabel: nama, kode, kategori, meja, pax undangan, pax hadir, jam masuk pertama, status. Bisa dicari dan difilter.
- Ringkasan per kategori dan per meja.
- Ekspor CSV (UTF-8 dengan BOM, supaya terbuka rapi di Excel).
- Diperbarui langsung (realtime) di semua perangkat.

### 6.6 Pengaturan acara
- Nama acara, tanggal, lokasi, dan teks pada kartu QR.
- Satu instalasi = satu acara di v1. Skema data sudah menyiapkan `event_id` untuk banyak acara nanti.

## 7. Alur utama

```
Admin: input/impor tamu ──> QR otomatis dibuat ──> unduh/bagikan kartu QR
                                                             │
Tamu datang ──> tunjukkan QR ──> Panitia scan ──> cek status ─┤
                                                             ├─ valid ──> atur pax ──> Konfirmasi ──> rekap ter-update
                                                             ├─ sudah masuk / jatah habis ──> peringatan
                                                             └─ tidak dikenal ──> catat walk-in?
```

## 8. Keputusan sementara (bisa diubah)

1. **Rombongan boleh datang terpisah**: satu QR bisa di-scan berkali-kali sampai jatah pax habis. Setiap scan dicatat di tabel `checkins`.
2. **Kelebihan pax** (datang lebih dari jatah): boleh masuk setelah **admin** mengonfirmasi, dan ditandai di rekap. Panitia biasa tidak bisa (keputusan pemilik, 22 Des 2026; sama dengan 6.3).
3. **Banyak HP scanner**: data disimpan di Supabase dengan realtime supaya semua panitia melihat angka yang sama.
4. **Login**: panitia masuk pakai PIN acara atau magic link email (Supabase Auth). Tanpa login, data tidak bisa dibaca.
5. **Bahasa antarmuka**: Indonesia.

## 9. Pertanyaan terbuka

- [ ] Berapa perkiraan jumlah reservasi dan total pax?
- [ ] Berapa titik pintu atau HP scanner?
- [ ] Apakah sinyal internet di venue stabil? Kalau tidak, perlu mode offline (antrean lokal lalu sinkron) di v1.1.
- [ ] Apakah denah meja perlu ditampilkan (peta meja), atau cukup nomor meja?
- [ ] Apakah perlu kapasitas per meja (mis. 1 meja = 6 kursi) untuk menghitung jumlah meja otomatis dari pax?
- [ ] QR dikirim lewat WA, cetak fisik, atau keduanya?
- [ ] Apakah perlu logo dan warna brand di kartu QR?

## 10. Kebutuhan non-fungsional

- **Mobile-first**: dipakai satu tangan di HP. Tombol minimal 44px, kontras tinggi (pintu masuk bisa terang atau gelap).
- **Performa**: halaman scanner siap dalam kurang dari 2 detik di 4G, dan deteksi QR kurang dari 500 ms.
- **Keamanan**: RLS Supabase aktif di semua tabel. Kode acak 6 karakter (31^6 ≈ 887 juta kombinasi). Tidak ada data pribadi di QR.
- **Keandalan**: penulisan check-in idempoten. Dua panitia memindai QR yang sama bersamaan tidak boleh melebihi jatah tanpa konfirmasi (dicek di database lewat fungsi `check_in`).
- **PWA**: bisa di-"Add to Home Screen" supaya panitia membukanya seperti aplikasi.

## 11. Rekomendasi teknis

| Lapisan | Pilihan | Alasan |
|---|---|---|
| Frontend | Next.js (App Router) + TypeScript + Tailwind | Satu repo, mudah di-deploy ke Vercel |
| Database, auth, realtime | Supabase | Postgres + RLS + realtime, sudah tersambung di akun |
| Generate QR | `qrcode` (npm) | Ringan, bisa ke canvas atau PNG |
| Scan QR | `BarcodeDetector` bawaan browser, dengan cadangan `jsqr` atau `@zxing/browser` | Cepat di Android Chrome, tetap jalan di iPhone Safari |
| Kartu dan lembar cetak | Canvas ke PNG, lembar A4 via halaman cetak CSS | Tanpa layanan luar |
| Deploy | Vercel + Supabase | HTTPS wajib untuk akses kamera |

Skema awal ada di `supabase/migrations/0001_init.sql`.

Halaman:
- `/` → dashboard rekap
- `/scan` → scanner pintu (halaman utama untuk panitia)
- `/tamu` → daftar, tambah, impor, dan kartu QR
- `/tamu/cetak` → lembar cetak A4
- `/pengaturan` → info acara
- `/login`

## 12. Milestone

| Tahap | Isi | Selesai kalau |
|---|---|---|
| M1 | Setup proyek, Supabase, skema, login | Bisa login dan tabel kosong tampil |
| M2 | CRUD tamu + impor CSV | 100 tamu contoh berhasil diimpor |
| M3 | Kode dan kartu QR + lembar cetak | Kartu bisa diunduh dan di-scan HP lain |
| M4 | Scanner + check-in + walk-in | Alur pintu berjalan di Android dan iPhone |
| M5 | Rekap realtime + ekspor CSV | Dua HP melihat angka yang sama |
| M6 | Uji coba acara tiruan (gladi) | 30 scan berturut-turut tanpa error |

## 13. Referensi

`prototype/index.html` adalah draf awal satu file (belum ada field meja dan belum pakai Supabase). Pakai sebagai acuan tampilan dan alur saja, bukan sebagai kode final.
