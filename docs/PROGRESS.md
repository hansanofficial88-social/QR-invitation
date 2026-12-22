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
Status: **kode dan test selesai**. Uji realtime lolos di Supabase lokal (dua "tab" memegang angka sama 0,5–1,0 detik setelah check-in, 3 dari 3 percobaan; + debounce 300 ms tetap < 3 detik). Tersisa: cek tampilan di dev server bersama dan buka CSV di Excel sungguhan.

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

Hasil pemeriksaan:
- `npm test`: 89 test lolos (37 milik M5). Lint dan typecheck bersih untuk semua file M5.
- `tests/db/rekap_realtime.test.ts` lolos 3/3 (0,53–0,99 detik). Temuan saat debugging: status `SUBSCRIBED` datang **sebelum** `postgres_changes` siap (pesan sistem "Subscribed to PostgreSQL" menyusul ±1 detik). Perubahan di celah itu tidak dikirim, jadi dashboard kini mengambil ulang data saat pesan itu tiba. Test juga hanya menghitung event untuk tamunya sendiri, karena test DB sesi lain bisa berjalan bersamaan.
- `npm run build` belum dijalankan: memori mesin tipis dan dev server dipakai bergantian (antrean M1 → M2 → M3 → M5 → M6).

Sisa untuk menutup M5:
1. Giliran dev server bersama: buka `/` di dua tab, check-in di `/scan`, cek `/pengaturan` sebagai admin dan panitia.
2. Buka CSV hasil ekspor di Excel sungguhan (Excel tidak terpasang di mesin pengembangan). Kalau Excel Anda berbahasa Inggris, pilih format "koma" sebelum ekspor.
3. `npm run build` saat mesin tidak dipakai sesi lain.

## M6: gladi, audit keamanan, PWA, dokumen (sesi M6, berjalan paralel)
Status: bagian yang tidak bergantung pada sesi lain sudah selesai dan di-commit. **Menunggu M1** (deps vitest/pg, `npm run gladi`, metadata PWA di layout, Supabase lokal jalan) untuk menjalankan test, simulasi gladi, dan cek tampilan 360px.

Sudah ada:
- PWA: `src/app/manifest.ts` (start_url `/scan`, standalone, portrait, theme `#0f172a`) dan ikon `public/icons/*` (192, 512, maskable 512, apple-touch 180), dibuat dengan `node scripts/pwa/buat-ikon.mjs` tanpa dependensi.
- `scripts/gladi/simulasi.mjs`: 30 check-in dari 2 "HP" lewat API (login OTP → `lookup_code` → `check_in` dengan `request_id`). Skenarionya mencakup 15 tamu tunggal, 6 rombongan yang masuk 2 gelombang di HP berbeda, 2 walk-in, kirim ulang request (harus tidak dobel), scan QR yang sama bersamaan di 2 HP (harus tepat 1 tercatat), jatah habis, kode tidak dikenal, dan batal check-in lalu catat ulang. Diperiksa: tepat 30 check-in aktif, pax per tamu sesuai rencana, rekap HP-1 = HP-2, waktu scan sampai tercatat < 5 detik. Hanya mau jalan di Supabase lokal; data `[CONTOH GLADI]` dihapus di akhir.
- `tests/db/m6_keamanan.test.ts`: matriks RLS per peran (anon, login bukan staff, panitia, admin) untuk events/guests/checkins/staff/guest_status, ditambah cek struktural: semua tabel RLS on, tidak ada policy `true`, view `security_invoker`, fungsi definer mengunci `search_path` dan tidak bisa dipanggil anon, tidak ada hak TRUNCATE untuk anon/authenticated, `lookup_code` tidak mengirim No. WA.
- `docs/PANDUAN-PANITIA.md` (scan, walk-in, batal check-in, masalah umum) dan `docs/DEPLOY.md` (Vercel + Supabase remote; **belum dijalankan**, wajib persetujuan pemilik).

Hasil audit statis (sebelum test dijalankan):
- Lolos: tidak ada secret/service role di `src/` (hanya `NEXT_PUBLIC_SUPABASE_URL`/`ANON_KEY`); `.env*` di-ignore kecuali `.env.example`; isi QR hanya `CHK:<KODE>` (M3, ada tesnya); client tidak menulis `checkins` langsung; tidak ada `dangerouslySetInnerHTML`; server action pengaturan cek peran admin; ekspor CSV tidak memuat No. WA.
- Dilaporkan ke M1: hak TRUNCATE default Supabase untuk anon/authenticated belum dicabut (TRUNCATE melewati RLS; tidak terjangkau lewat PostgREST, tapi perlu dicabut sebagai pertahanan berlapis). Komentar port Mailpit di seed salah.
- Dilaporkan ke M4: kontras teks putih di `orange-600` (3.56:1) dan `amber-600` (3.19:1) di /scan, dan `text-neutral-500` di mode gelap (3.78:1). Target AA 4.5:1.
- Dilaporkan ke M2/M3/M5: beberapa tombol/tautan teks di bawah 44px (`min-h-8` atau tanpa tinggi minimum).
- Catatan, bukan celah: panitia bisa membatalkan check-in siapa pun lewat `void_checkin` (UI hanya menawarkan check-in terakhir dari HP sendiri; jejak `voided_by` tersimpan). Panitia bisa membaca No. WA tamu lewat `guests`. Pemilihan karakter di `gen_guest_code` sedikit bias (256 mod 31), dampaknya bisa diabaikan.

Keputusan M6:
- Simulasi gladi lewat API Supabase (bukan SQL langsung) supaya RLS, RPC, dan login OTP ikut teruji seperti di HP asli.
- Ikon digambar sendiri lewat script (tanpa logo brand; logo masih pertanyaan terbuka di PRD 9).

Sisa untuk menutup M6:
1. Setelah M1 siap: `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:db` (termasuk m6_keamanan), `npm run gladi` bersih.
2. Cek tampilan 360px di /scan, /tamu, /, /pengaturan, /login (DevTools mode HP), dan cek manifest di Lighthouse/Application.
3. Cek ulang langkah login di PANDUAN-PANITIA.md dengan halaman /login M1 yang sudah jadi.
4. Tutup PROGRESS dengan daftar langkah sebelum hari H.

## M3: Kode dan kartu QR + lembar cetak (sesi M3, berjalan paralel)
Status: kode selesai dan dites (commit 7eb45a0). Uji ujung ke ujung di aplikasi **menunggu M1** (Supabase lokal, login) dan **uji scan dengan HP sungguhan** belum dilakukan.

Sudah ada:
- `src/lib/qr/payload.ts`: isi QR hanya `CHK:<KODE>` (huruf besar, alfabet sama dengan constraint `guests.code`), ECC M. `QR_PREFIX` juga dipakai scanner M4.
- `src/lib/qr/card.ts`: renderer kartu 3:4 tanpa DOM (dipakai di browser dan di test). Isinya: nama acara (dari `events.name`), tanggal · lokasi, QR, nama tamu, "8 PAX · Meja A3, A4", kode, dan instruksi (`events.card_text`, dengan teks bawaan). Semua teks diukur dulu, lalu QR mengisi sisa ruang (maks. 64% lebar). Teks panjang dikecilkan sampai 2 baris lalu dipotong dengan elipsis, jadi tidak pernah menimpa QR.
- `src/components/qr/KartuQrActions.tsx`: tombol "Unduh kartu" (PNG 1200×1600) dan "Bagikan ke WA" (`wa.me/<nomor>?text=` berisi teks undangan dan kode; tanpa nomor: `wa.me/?text=`, lalu kontak dipilih di WA). Sudah dipasang M2 di lembar edit tamu.
- `/tamu/cetak` (`src/app/tamu/cetak`, `src/components/qr/CetakClient.tsx`, `src/lib/qr/sheet.ts`): A4 tegak, 3 × 4 = 12 kartu 52,5 × 70 mm (≈300 dpi) per halaman, garis potong putus-putus per kartu, nav tidak ikut tercetak. Tanpa parameter: semua tamu non-walk-in, urut nama. `?sel=1` membaca id dari sessionStorage (dipakai M2 untuk hasil filter); `?ids=` juga diterima.
- Test `src/lib/qr/qr.test.ts` (19): format isi QR, teks kartu, normalisasi nomor WA, dan **kartu PNG dirender dengan @napi-rs/canvas lalu di-decode dengan jsQR** pada ukuran unduhan 1200 px, ukuran cetak 620 px, versi diperkecil 4× (mirip foto dari jauh), dan versi dengan teks sangat panjang. Semuanya terbaca `CHK:<KODE>` tanpa data pribadi.
- Cek lembar cetak: HTML dengan CSS cetak yang sama dicetak ke PDF lewat Chrome headless (14 kartu contoh → 2 halaman). Halaman penuh berisi 12 kartu rapi, halaman terakhir hanya memiliki garis potong di sekitar kartu yang ada.

Keputusan M3:
- Kartu netral hitam-putih (pertanyaan terbuka "logo dan warna brand": dijawab pemilik **netral dulu**).
- Tanpa nomor meja, kartu menulis "8 PAX · 2 meja" (atau "8 PAX" bila 0 meja).
- Nomor WA untuk wa.me: `08…`/`8…` → `628…`, `+62…`/`62…` tetap, nomor asing dengan `+` dipertahankan.
- Lembar cetak memakai PNG dari renderer yang sama (satu desain untuk unduhan dan cetak), bukan HTML terpisah.
- Tanpa migrasi; kode undangan dibuat oleh `gen_guest_code()` (M4).

Sisa untuk menutup M3 (setelah M1 siap):
1. Login sebagai admin, buka /tamu, lalu unduh kartu satu tamu contoh dan **scan dari HP lain** (kamera bawaan atau /scan). Hasilnya harus `CHK:<KODE>`.
2. Buka /tamu/cetak dengan 100 tamu contoh, Cetak → A4, skala 100%, lalu periksa pratinjau, ukuran 5,25 × 7 cm, dan hasil cetak kertas bisa di-scan.
3. Tekan "Bagikan ke WA" di HP, untuk tamu dengan nomor dan tanpa nomor.
4. Typecheck/lint seluruh repo saat ini gagal hanya di file sesi lain (layout/login/`database.types`, tests/db `pg`, aturan react-hooks di scan). File M3 bersih.
