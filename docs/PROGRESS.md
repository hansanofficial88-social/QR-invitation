# Progress

Diperbarui: 22 Desember 2026

## Milestone selesai
- (belum ada)

## Sedang dikerjakan
- **M1**: setup Next.js + TypeScript + Tailwind, Supabase lokal, perbaikan skema, migrasi lokal, login panitia, layout mobile-first (Scan / Tamu / Rekap / Pengaturan).

## Keputusan yang diambil
- Repo git dibuat di folder ini (`main`). Identitas commit diset lokal di repo.

## Masalah yang belum beres
- (belum ada)

## Langkah berikutnya
- Selesaikan M1.

## M2: CRUD tamu + impor CSV (sesi M2, berjalan paralel dengan M1)
Status: kode selesai, **menunggu fondasi M1** (klien Supabase, auth, PageShell, vitest, test:db) untuk verifikasi ujung ke ujung.

Sudah ada:
- `src/lib/tamu/validate.ts`: validasi satu tamu (dipakai form dan impor). Nama dan pax wajib; jumlah meja bawaan 1; nomor meja dipisah koma/titik koma, huruf besar, unik; kategori baku (VIP/Mitra/Media/Umum) diseragamkan; No. WA dinormalkan (angka 0 depan yang dibuang Excel ditambahkan lagi dengan peringatan; angka ilmiah ditolak).
- `src/lib/tamu/import.ts`: parser CSV/tempelan tanpa dependensi. Pemisah koma, `;` (Excel Indonesia), atau tab (tempel dari Excel/Sheets) terdeteksi otomatis. Header opsional; tanpa header, kolom dibaca berurutan sesuai `data/tamu-template.csv`. Ada alias nama kolom. Maksimal 2000 baris sekali impor.
- `src/lib/tamu/api.ts`: list (view `guest_status`), tambah, edit, hapus, impor massal (satu insert, jadi atomik), dan realtime.
- `src/app/tamu/page.tsx` + `src/components/tamu/*`: daftar mobile-first; cari; filter status hadir/kategori/meja (memakai `filterRows` dari `src/lib/rekap.ts`); form tambah/edit; hapus dengan dialog konfirmasi (peringatan ekstra bila tamu sudah check-in); impor (unggah CSV atau tempel) dengan pratinjau, baris salah ditandai merah dan peringatan kuning, lalu konfirmasi sebelum simpan. Tulis hanya untuk admin, panitia hanya melihat.
- Integrasi M3: `KartuQrActions` di lembar edit, dan tautan "Cetak semua kartu" / "Cetak kartu (N)" ke `/tamu/cetak?ids=…`.
- `scripts/seed-tamu-contoh.mjs` → `data/tamu-contoh-100.csv` (100 tamu, deterministik). Penanda data contoh: nama diawali `[CONTOH]`, keterangan `DATA CONTOH`, No. WA blok palsu `08120000xxxx`. Opsi `--sql` menulis `supabase/seed/10_m2_tamu.sql`, tapi **tidak** dibuat secara bawaan supaya daftar tetap kosong untuk uji impor lewat UI.
- Test: `tests/unit/tamu-import.test.ts` (19 test, lolos dengan vitest sementara), `tests/db/m2_tamu.test.ts` (impor 100 dengan kode unik, impor atomik, edit/hapus + cascade check-in, RLS panitia/anon). Test DB belum dijalankan karena `tests/db/helpers.ts` dari M1 belum ada.

Keputusan M2:
- Kode undangan dibuat database (`gen_guest_code()` dari M4), tidak di client. M2 tidak butuh migrasi sendiri.
- Impor menyimpan baris yang valid saja; baris salah dilewati dan disebutkan di dialog konfirmasi. Nama ganda hanya peringatan, bukan galat.
- Kelas tombol/input didefinisikan di `src/components/tamu/ui.ts`, bukan di `globals.css` (milik M1).

Sisa untuk menutup M2 (setelah M1 siap):
1. `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:db` lolos.
2. Login sebagai admin, buka /tamu, impor `data/tamu-contoh-100.csv` lewat UI → 100 tamu tampil.
3. Uji edit dan hapus lewat UI.

## M5: Rekap realtime + ekspor CSV + /pengaturan (sesi M5, berjalan paralel dengan M1)
Status: logika selesai dan dites; UI selesai ditulis, **menunggu fondasi M1** (klien Supabase, `getStaff`, `PageShell`, vitest, Supabase lokal) untuk typecheck, lint, build, dan uji realtime.

Sudah ada:
- `src/lib/rekap.ts`: agregasi murni dari view `guest_status`: pax hadir/diundang (+ kelebihan), reservasi check-in/total, meja terisi/dipesan, walk-in (reservasi + pax), total orang di dalam; ringkasan per kategori dan per meja; `filterRows`/`sortRows`/`filterOptions` (cari nama/kode/meja/kategori/keterangan tanpa peduli huruf besar dan aksen); format jam WIB. Dipakai juga oleh M2.
- `src/lib/csv.ts`: ekspor CSV UTF-8 dengan BOM, CRLF, kolom sesuai PRD 6.5 (+ jumlah meja, lebih dari jatah, keterangan). Tidak mengekspor No. WA.
- `src/components/rekap/useRekapData.ts`: berlangganan Realtime `guests` + `checkins`; setiap perubahan → ambil ulang `guest_status` (debounce 300 ms, per halaman 1000 baris). Polling cadangan 10 detik hanya saat kanal putus; segarkan saat layar HP menyala lagi / kembali online. Indikator "Langsung / Terputus".
- `src/components/rekap/RekapDashboard.tsx` + `src/app/page.tsx`: 4 kartu angka, ringkasan per kategori dan per meja (klik untuk memfilter tabel), tabel rekap dengan cari, filter status/kategori/meja, urutan, daftar kartu di HP dan tabel di layar lebar, tombol Ekspor CSV (berisi baris yang sedang tampil).
- `src/app/pengaturan/*` + `src/lib/pengaturan.ts`: form nama acara, tanggal, lokasi, teks kartu QR, dengan pratinjau kartu. Server action cek peran admin (RLS tetap penjaga utama); panitia hanya melihat. Kalau belum ada baris `events`, simpan pertama membuatnya.
- Test: `src/lib/{rekap,csv,pengaturan}.test.ts` (37 test, lolos dengan vitest sementara). `tests/db/rekap_realtime.test.ts`: dua klien panitia berlangganan seperti dashboard, klien ketiga `check_in`; mengukur waktu sampai kedua "tab" memegang angka yang sama dan memastikan < 3 detik (termasuk debounce). Juga cek panitia tidak bisa mengubah `events`.

Keputusan M5:
- **Pemisah CSV bawaan titik koma (`;`)**, karena Excel dengan regional Indonesia memakai `;` sebagai pemisah daftar (file ber-koma terbuka dalam satu kolom). Ada pilihan "Excel Inggris / Sheets (koma)" di halaman rekap.
- Kode undangan yang mirip angka (mis. `234E56` → dibaca Excel 2,34E+58) diekspor sebagai `="234E56"`; sel yang diawali `= + - @` diberi awalan `'` (cegah formula injection).
- Jam di rekap dan CSV selalu WIB (Asia/Jakarta), format `YYYY-MM-DD HH:mm` supaya dikenali Excel.
- Pax undangan, reservasi, dan meja hanya menghitung undangan; walk-in dihitung terpisah. Meja terisi = `table_count` dari reservasi yang sudah check-in minimal 1 orang. Di ringkasan per meja, reservasi dengan beberapa meja dihitung di setiap mejanya.
- Realtime memakai "event → ambil ulang view", bukan menghitung delta di client: lebih sederhana dan tidak bisa salah hitung saat check-in dibatalkan.

Sisa untuk menutup M5 (setelah M1 siap):
1. `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run test:db` lolos.
2. Buka `/` di dua tab/HP, scan di `/scan`, pastikan angka sama < 3 detik.
3. Buka CSV hasil ekspor di Excel (Excel tidak terpasang di mesin pengembangan ini, jadi belum dicek di Excel sungguhan).
