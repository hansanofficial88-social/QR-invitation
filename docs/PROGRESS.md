# Progress

Diperbarui: 22 Desember 2026

## Milestone selesai
- **M1** (22 Des 2026): setup proyek, Supabase lokal, perbaikan skema, migrasi lokal, login panitia, layout mobile-first. Detail di bagian "M1" di bawah.
- **M2** (22 Des 2026): CRUD tamu, cari/filter, impor CSV/tempel dengan pratinjau, 100 tamu contoh. Detail di bagian "M2" di bawah.
- **M4** (22 Des 2026): halaman /scan, check-in atomik, walk-in, batal check-in, test race condition. Lolos di lokal; uji di HP sungguhan masih tersisa. Detail di bagian "M4" di bawah.
- **M6** (22 Des 2026): audit keamanan, PWA, cek 360px, simulasi gladi bersih, panduan panitia, langkah deploy, dan daftar langkah sebelum hari H. Detail di bagian "M6" di bawah.

## Verifikasi lokal menyeluruh (22 Des 2026, 18.2x–18.3x)
Dijalankan dari tree bersih (commit 8cacd62), Supabase lokal dengan migrasi 0001, 0002, 0400, 0600 terpasang.

| Pemeriksaan | Hasil |
|---|---|
| `npm run typecheck`, `npm run lint` | bersih |
| `npm test` | 89/89 |
| `npm run test:db` (5 kali) | 72/72 di 4 dari 5 putaran. Putaran gagal: lihat catatan di bawah |
| `npm run gladi` | bersih: 30 check-in, 2 HP, 0 dobel, p95 85 ms; data gladi terhapus (0 sisa) |
| `npm run build` | lolos (14 detik), 9 route |
| `scripts/cek-login-m1.mjs` (server produksi :3100) | semua lolos |
| `scripts/m6/cek-tampilan.mjs` 360px | 22/22 lolos |

Catatan `test:db` yang tidak stabil (belum diperbaiki):
- `m6_keamanan` afterAll gagal sekali dengan `checkins_scanned_by_fkey`: hapus `auth.users` ditolak karena masih ada check-in yang `scanned_by`-nya user test. Kemungkinan besar karena file yang sama dijalankan bersamaan dari sesi lain (UUID user test tetap). Akar masalahnya FK `checkins.scanned_by` (dan `voided_by`) tanpa `on delete set null`. Usulan: migrasi kecil `on delete set null`, atau cleanup test menghapus check-in milik user test dulu.
- Saat mesin sibuk (putaran 75 detik, normalnya 11 detik): test "12 HP bersamaan" timeout 20 detik, dan test realtime mengukur 4,99 detik (target < 3 detik). Masalah beban mesin, bukan logika.

Temuan kecil lain:
- Rekap menampilkan dua angka meja yang berbeda: kartu "Meja terisi 0 / 80" (jumlah `table_count`) dan "Per meja (0 terisi dari 72)" (nomor meja unik). Bisa membingungkan panitia; perlu keputusan pemilik soal definisi meja.
- Tamu undangan boleh `table_count = 0` ("4 pax · 0 meja" di data contoh), padahal PRD bilang jumlah meja wajib dengan bawaan 1.
- DB lokal masih berisi 1 tamu `[CONTOH E2E] Rombongan` (3K6JDJ) sisa uji M4, padahal tercatat sudah dihapus. Dibiarkan (bukan buatan sesi ini).

## Sedang dikerjakan
- M2 sampai M6 dikerjakan oleh sesi paralel (lihat bagian masing-masing di bawah).

## M1: fondasi (selesai)
Sudah ada:
- Next.js 16.5 (App Router) + TypeScript + Tailwind 4. `next.config.ts` tanpa Cache Components.
- Supabase lokal (`supabase/config.jsonc`), port **554xx** (543xx dipakai proyek lain di mesin ini): API 55421, DB 55422, Mailpit 55424. Signup mati. Email login berisi kode OTP 6 digit (`supabase/templates/magic_link.html`).
- Migrasi `0002_m1_perbaikan_skema.sql`: tabel `staff` (admin | panitia) + `is_staff()` / `is_admin()`; RLS per peran (baca: anggota staff; tulis events/guests: admin; checkins: baca saja, tulis lewat fungsi M4); anon dicabut semua termasuk TRUNCATE; `updated_at` + trigger; nama tamu tidak boleh kosong; view `guest_status` dibuat ulang dengan kolom eksplisit. `check_in` versi 0001 dicabut, diganti versi aman di `0400_m4`.
- Seed `supabase/seed/00_m1_dasar.sql` (DATA CONTOH): acara `[CONTOH] Grand Opening`, `admin@contoh.test` (admin), `panitia@contoh.test` (panitia).
- Login `/login`: email → kode 6 digit → masuk (`signInWithOtp` dengan `shouldCreateUser: false`, lalu `verifyOtp`). Pesan galat bahasa Indonesia. `src/proxy.ts` mengalihkan semua route ke `/login?next=…` kecuali `/login`, `/auth/*`, dan aset/ikon/manifest. Keluar: `POST /auth/keluar`.
- Layout: bilah atas oranye + tombol Keluar, nav bawah 4 menu (Scan / Tamu / Rekap / Pengaturan), target sentuh ≥ 44 px, safe-area iPhone, `print:hidden`. `PageShell` untuk judul halaman.
- Kontrak untuk sesi lain: `src/lib/supabase/{client,server}.ts` → `createClient()`, `src/lib/auth.ts` → `getStaff()`, `src/lib/supabase/database.types.ts` (`npm run db:types`), `tests/db/helpers.ts` → `withRole()`.
- Test: `src/lib/{login,routes}.test.ts`, `tests/db/m1_rls.test.ts` (13 test RLS per peran), `scripts/cek-login-m1.mjs` (uji asap login + 4 menu via HTTP dengan UA HP).

Cara menguji M1:
1. `npx supabase start` lalu `npx supabase db reset` (lokal saja).
2. Salin `.env.example` ke `.env.local`, isi `NEXT_PUBLIC_SUPABASE_ANON_KEY` dari `npx supabase status`.
3. `npm run dev -- -H 0.0.0.0`, buka `http://<IP-laptop>:3000` di HP (satu Wi-Fi). Masuk dengan `admin@contoh.test`; kodenya ada di Mailpit `http://127.0.0.1:55424`.
4. Otomatis: `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:db`, dan `node --env-file=.env.local scripts/cek-login-m1.mjs`.

Hasil terakhir (22 Des, 16:5x): typecheck dan lint bersih, `npm test` 89/89, `npm run test:db` 64/64 (5 file), uji asap login lolos.

## Keputusan yang diambil
- Repo git di folder ini (`main`), remote `origin` = https://github.com/hansanofficial88-social/QR-invitation (publik). Identitas commit diset lokal di repo memakai email noreply GitHub (`365534013+hansanofficial88-social@users.noreply.github.com`) sejak 22 Des; commit sebelumnya masih memakai email pribadi.
- Supabase remote (22 Des): project `vphtvjkooufuawsovixt` (Singapura). Pengaturannya disimpan di `.env.remote` (diabaikan git, berisi password DB). `.env.local` tetap lokal supaya test dan sesi lain tidak menulis ke remote. Koneksi sudah dicek (hanya baca): Postgres 17, skema `public` masih kosong, belum ada migrasi. Prisma, `@supabase/server`, dan `utils/supabase/*` dari panduan dashboard **tidak** dipasang: aplikasi sudah memakai `@supabase/ssr` di `src/lib/supabase` dan migrasi SQL Supabase. `NEXT_PUBLIC_SUPABASE_ANON_KEY` diisi publishable key. `db push` belum dijalankan dan menunggu persetujuan pemilik.
- Login memakai **kode OTP lewat email** (bagian dari opsi "magic link email" di PRD 8.4), bukan tautan, supaya bisa dipakai di HP tanpa pindah aplikasi. PIN acara tidak dibuat.
- Hanya user di tabel `staff` yang bisa membaca data. Login yang bukan panitia ditolak (signup mati, `shouldCreateUser: false`).
- Perbaikan skema dibuat sebagai migrasi baru (`0002`), bukan mengubah `0001`, supaya urutan dengan `0400_m4` jelas.
- Nomor migrasi per milestone: M1 0002–0099, M2 0200, M3 0300, M4 0400, M5 0500, M6 0600. Seed per file di `supabase/seed/*.sql`.
- Supabase lokal hemat memori: Studio, storage, edge runtime, analytics dimatikan di config. Versi image dipatok di `supabase/.temp/*-version` (tidak di-commit) supaya memakai image yang sudah ada; di mesin lain CLI akan mengunduh versi terbaru.
- `@types/node` dinaikkan ke ^24 (syarat vitest 5). Config vitest berekstensi `.mts`.
- Satu server dev bersama untuk semua sesi (memori mesin ±8 GB, sering tersisa < 500 MB).

## Masalah yang belum beres
- Keputusan pemilik (diteruskan lewat sesi M6, 22 Des):
  1. Memaksa tambah pax saat jatah habis: **hanya admin** (sesuai `0400_m4`; PRD 8.2 sudah disamakan).
  2. Tamu yang sudah check-in **tidak boleh dihapus** (`0600_m6`, galat `TAMU_SUDAH_CHECKIN`). Sudah diterapkan ke DB lokal.
- ~~Cara menambah akun panitia?~~ **Dijawab pemilik (22 Des): cukup lewat SQL**, tanpa menu di /pengaturan. Perintahnya (lihat, tambah, ubah peran, cabut) ada di `docs/DEPLOY.md` bagian 4.
- `npm run test:db` dari beberapa sesi bersamaan bisa timeout (DB lokal sama). Jalankan bergantian.
- `npm run build` lolos (22 Des, dijalankan sesi M5: 56 detik, 9 route, tanpa peringatan). Build itu memakai working tree yang masih berisi perubahan M2 yang belum di-commit; ulangi setelah semua sesi commit.
- Belum diuji di HP sungguhan; uji M1 dilakukan lewat HTTP dengan user-agent HP (ekstensi Chrome tidak tersambung).

## Langkah berikutnya
- Sesi M2–M6 menutup milestone masing-masing memakai server dev bersama (antrean M2 → M3 → M5 → M6).
- Setelah semua sesi selesai: `npm run build` sekali lagi dari tree yang bersih, lalu uji di HP sungguhan.

## M2: CRUD tamu + impor CSV (selesai)
Status: **selesai**. Semua kriteria PRD M2 terpenuhi dan diuji lewat UI.

Sudah ada:
- `src/lib/tamu/validate.ts`: validasi satu tamu (dipakai form dan impor). Nama dan pax wajib; jumlah meja bawaan 1; nomor meja dipisah koma/titik koma, huruf besar, unik; kategori baku (VIP/Mitra/Media/Umum) diseragamkan; No. WA dinormalkan (angka 0 depan yang dibuang Excel ditambahkan lagi dengan peringatan; angka ilmiah ditolak).
- `src/lib/tamu/import.ts`: parser CSV/tempelan tanpa dependensi. Pemisah koma, `;` (Excel Indonesia), atau tab (tempel dari Excel/Sheets) terdeteksi otomatis. Header opsional; tanpa header, kolom dibaca berurutan sesuai `data/tamu-template.csv`. Ada alias nama kolom. Maksimal 2000 baris sekali impor.
- `src/lib/tamu/api.ts`: list (view `guest_status`), tambah, edit, hapus, impor massal (satu insert, jadi atomik), dan realtime.
- `src/app/tamu/page.tsx` + `src/components/tamu/*`: daftar mobile-first; cari; filter status hadir/kategori/meja (memakai `filterRows` dari `src/lib/rekap.ts`); form tambah/edit; hapus dengan dialog konfirmasi (tamu yang sudah check-in tidak punya tombol Hapus dan diberi penjelasan, sesuai keputusan pemilik dan migrasi 0600; bila database menolak dengan `TAMU_SUDAH_CHECKIN`, mis. tamu baru di-scan di HP lain, muncul pesan ramah dan form dimuat ulang); impor (unggah CSV atau tempel) dengan pratinjau, baris salah ditandai merah dan peringatan kuning, lalu konfirmasi sebelum simpan. Tulis hanya untuk admin, panitia hanya melihat.
- Integrasi M3: `KartuQrActions` di lembar edit, dan tautan "Cetak semua kartu" (`/tamu/cetak`) / "Cetak kartu (N)" saat filter aktif (id disimpan di `sessionStorage` dengan kunci `SELECTION_KEY`, lalu `/tamu/cetak?sel=1`; URL ratusan UUID kena error 431).
- `scripts/seed-tamu-contoh.mjs` → `data/tamu-contoh-100.csv` (100 tamu, deterministik). Penanda data contoh: nama diawali `[CONTOH]`, keterangan `DATA CONTOH`, No. WA blok palsu `08120000xxxx`. Opsi `--sql` menulis `supabase/seed/10_m2_tamu.sql`, tapi **tidak** dibuat secara bawaan supaya daftar tetap kosong untuk uji impor lewat UI.
- Test: `tests/unit/tamu-import.test.ts` (19 test) dan `tests/db/m2_tamu.test.ts` (6 test: impor 100 dengan kode unik, impor atomik, edit lalu hapus tamu belum hadir, hapus tamu hadir ditolak `TAMU_SUDAH_CHECKIN` lalu boleh setelah `void_checkin`, RLS panitia/anon). Test atomik menghitung baris bertanda unik, bukan total, supaya stabil saat file test lain berjalan paralel.

Keputusan M2:
- Kode undangan dibuat database (`gen_guest_code()` dari M4), tidak di client. M2 tidak butuh migrasi sendiri.
- Impor menyimpan baris yang valid saja; baris salah dilewati dan disebutkan di dialog konfirmasi. Nama ganda hanya peringatan, bukan galat.
- Kelas tombol/input didefinisikan di `src/components/tamu/ui.ts`, bukan di `globals.css` (milik M1).

Hasil verifikasi (22 Des 2026):
- `npm run typecheck` lolos; eslint bersih untuk file M2; `npm test` 89/89 lolos (semua milestone); test DB M2 5/5 lolos (3x berturut-turut).
- Uji UI ujung ke ujung (Playwright headless, viewport 390x844, server dev bersama :3000, login admin@contoh.test lewat OTP Mailpit):
  - Tempel dari Excel (tab, tanpa header): pratinjau menandai baris benar / salah ("dua" sebagai pax) / peringatan (WA tanpa 0), lalu ditutup tanpa simpan.
  - Impor `data/tamu-contoh-100.csv`: pratinjau "100 siap disimpan, 5 peringatan, 309 pax", konfirmasi, "100 tamu berhasil disimpan". Di DB: 100 tamu, 100 kode unik.
  - Cari "CV Maju" (3 cocok), filter Mitra + meja A1 (1), filter status Belum datang (100).
  - Edit pax/meja/keterangan tersimpan dan kode tetap; pax kosong ditolak di form.
  - Hapus: dialog konfirmasi, Batal tidak menghapus, "Ya, hapus" menghapus.
  - Tambah lewat form: kode 6 karakter dibuat otomatis, kategori "vip" diseragamkan jadi VIP.
- Bug yang ditemukan saat uji dan diperbaiki: form ditutup sebelum daftar selesai dimuat ulang, jadi daftar sesaat masih menampilkan data lama. Sekarang daftar dimuat ulang dulu, dan jawaban muat yang sudah usang diabaikan.
- Temuan M6 diperbaiki: /tamu memakai token warna tema (ikut mode gelap; sebelumnya nama tamu 1.14:1 di HP bertema gelap), target sentuh minimal 44px, dan baris tombol/filter muat di layar 360px. `scripts/m6/cek-tampilan.mjs`: /tamu lolos untuk admin dan panitia, terang dan gelap.
- Larangan hapus tamu hadir (0600, 22 Des): test DB 6/6 lolos, typecheck dan lint bersih. Tampilan UI sudah dicek di browser (360 px, admin): tamu sementara "[CONTOH] Uji Hadir M2 (sementara)" dibuat, di-check-in 2 pax lewat `check_in`, lalu form edit-nya dibuka. Tombol Hapus tidak muncul dan pesan "Tamu ini sudah check-in 2 pax, jadi tidak bisa dihapus..." tampil. Setelah itu check-in dibatalkan dengan `void_checkin` dan tamu sementara dihapus (sisa 0).
- Isi DB lokal setelah uji: 100 tamu [CONTOH] (99 dari impor + "[CONTOH] Tamu Manual M2"), semuanya belum check-in. Dipakai M3 untuk uji kartu.

Cara menguji ulang:
1. `npm run seed:tamu` (membuat ulang `data/tamu-contoh-100.csv`).
2. Login admin, buka /tamu, "Impor CSV / tempel", pilih file tersebut, cek pratinjau, Simpan, konfirmasi.
3. Ketuk satu tamu untuk edit; tombol "Hapus" di lembar edit membuka konfirmasi.

Catatan: `next dev` menampilkan tombol indikator "N" di pojok kiri bawah yang menutupi sebagian tombol "Batal"; hanya di mode dev.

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

Pemeriksaan ulang ("apa yang kurang"), diperbaiki di e7d324d:
- Pratinjau kartu di /pengaturan sekarang digambar dengan `drawCard` milik M3 (sama persis dengan unduhan dan lembar cetak). Sebelumnya tiruan HTML yang tidak menampilkan teks bawaan saat teks kartu dikosongkan.
- Rekap hanya menghitung tamu acara aktif (acara pertama, sama seperti /pengaturan dan `walk_in`), supaya data acara lain tidak tercampur. Ada pesan jelas bila acara belum diatur.
- `/` mengalihkan user yang login tapi bukan panitia ke /login (sama seperti /tamu). Sebelumnya mereka melihat rekap kosong yang menyesatkan.
- Uji asap di dev server lewat HTTP (ekstensi Chrome tidak tersambung): admin dan panitia membuka `/` dan `/pengaturan` dengan status 200 tanpa error render; tombol Simpan hanya untuk admin; tanpa login dialihkan ke /login.

Sisa untuk menutup M5:
1. Buka CSV hasil ekspor di Excel sungguhan (Excel tidak terpasang di mesin pengembangan). Kalau Excel Anda berbahasa Inggris, pilih format "koma" sebelum ekspor.
2. Coba di dua HP sungguhan: buka Rekap, scan di HP lain, lihat angka berubah. Uji otomatisnya sudah lolos, tapi uji di browser belum dilakukan.
3. ~~`npm run build`~~: **lolos** (22 Des, 56 detik, Turbopack, TypeScript bersih). Semua 9 route ter-build; `/` dan `/pengaturan` dinamis.

Catatan kecil yang tidak diubah:
- Tabel `events` tidak ada di publication realtime. Nama acara di dashboard baru berubah saat ada perubahan tamu/check-in berikutnya atau saat halaman dibuka ulang.
- Setiap perubahan memicu ambil ulang seluruh `guest_status`. Untuk ratusan tamu ini ringan; kalau tamu ribuan dan HP dashboard banyak, perlu ditinjau lagi (jumlah tamu masih pertanyaan terbuka di PRD).
- Zona waktu WIB ditetapkan di kode. Kalau venue di luar WIB, perlu diubah.

## M6: gladi, audit keamanan, PWA, dokumen (selesai)
Status: **selesai** (22 Des 2026, 17:1x). Semua test lolos, simulasi gladi bersih, dokumen siap. Deploy dan migrasi remote **belum** dijalankan (menunggu persetujuan pemilik).

Hasil akhir (diulang setelah semua sesi memperbaiki temuan, DB lokal sedang sepi):
| Pemeriksaan | Hasil |
|---|---|
| `npm run typecheck` | bersih |
| `npm run lint` | bersih |
| `npm test` | 89/89 lolos |
| `npm run test:db` | 72/72 lolos (6 file, termasuk `m6_keamanan` 21 test dan `m6_hapus_tamu` 7 test; dengan 0600 terpasang) |
| `npm run gladi` | **bersih**: 30 check-in dari 2 HP, 0 dobel, rekap kedua HP sama (62 orang), p95 189 ms, terlama 264 ms |
| Cek tampilan 360px (`scripts/m6/cek-tampilan.mjs`) | **22/22 lolos**: `/login`, `/scan`, `/tamu`, `/`, `/pengaturan`, `/tamu/cetak` untuk admin & panitia, mode terang & gelap (tanpa geser samping, target ≥ 44 px, kontras AA) |
| PWA | `/manifest.webmanifest` dan 4 ikon bisa diambil tanpa login; meta `theme-color`, `apple-touch-icon`, `apple-mobile-web-app-*`, `viewport-fit=cover` ada |

Yang dibuat M6:
- PWA: `src/app/manifest.ts` (start_url `/scan`, standalone, portrait, theme `#cc3a10`) dan `public/icons/*` (192, 512, maskable 512, apple-touch 180) dari `node scripts/pwa/buat-ikon.mjs`. Tanpa service worker: Chrome Android dan Safari iOS tetap bisa "Add to Home Screen". Mode offline memang di luar v1 (PRD 9).
- `scripts/gladi/simulasi.mjs` (`npm run gladi`): 30 check-in dari 2 HP lewat API (login OTP → `lookup_code` → `check_in` dengan `request_id`), dengan skenario rombongan 2 gelombang di HP berbeda, walk-in, kirim ulang request, QR sama dipindai 2 HP bersamaan, jatah habis, kode tidak dikenal, dan batal lalu catat ulang. Hanya mau jalan di Supabase lokal; data `[CONTOH GLADI]` dihapus di akhir (sudah dicek: 0 sisa).
- `tests/db/m6_keamanan.test.ts`: matriks RLS per peran (anon, login bukan staff, panitia, admin) + cek struktural (RLS on di semua tabel, tidak ada policy `true`, view `security_invoker`, fungsi definer mengunci `search_path` dan tertutup untuk anon, tidak ada TRUNCATE untuk anon/authenticated, `lookup_code` tidak mengirim No. WA).
- `scripts/m6/cek-tampilan.mjs`: Chrome headless 360px, hanya GET, memeriksa geser samping, target sentuh 44 px, dan kontras WCAG AA di mode terang & gelap. Screenshot ditulis ke folder sementara.
- `docs/PANDUAN-PANITIA.md` (login, scan, walk-in, batal check-in, masalah umum; label sama dengan UI) dan `docs/DEPLOY.md` (Vercel + Supabase remote).

Audit keamanan:
- Lolos: tidak ada secret/service role di `src/`; `.env*` di-ignore (kecuali `.env.example`); isi QR hanya `CHK:<KODE>`; client tidak pernah menulis `checkins` langsung; tidak ada `dangerouslySetInnerHTML`; server action pengaturan cek peran admin; ekspor CSV tanpa No. WA; email bukan panitia ditolak saat login.
- Sudah diperbaiki sesi pemilik: hak TRUNCATE dicabut (M1); kontras tombol /scan (M4); warna aksen `#ff4a1c` → `#cc3a10` (M1); nama tamu tak terbaca di mode gelap /tamu (M2); tombol < 44 px (M2, M3, M5); /tamu/cetak bisa digeser di HP dan kontras mode gelapnya (M3); tombol "Bagikan ke WA" `#128c3e` → `#0f7a35` (M3).
- Catatan, bukan celah: panitia bisa membatalkan check-in siapa pun lewat `void_checkin` (UI hanya menawarkan check-in terakhir dari HP sendiri; `voided_by` tercatat). Panitia bisa membaca No. WA lewat tabel `guests`. `gen_guest_code` sedikit bias (256 mod 31), dampaknya bisa diabaikan.

Masih terbuka (kecil):
- Scan pertama tiap HP setelah login bisa 2–3 detik saat mesin sibuk (permintaan pertama sesi baru); berikutnya < 0,5 detik. Query `lookup_code` sendiri 2 ms (pakai index). Solusinya scan pemanasan, lihat daftar hari H.
- `npm run test:db` dari beberapa sesi bersamaan bisa timeout; saat sepi selalu lolos.

Keputusan M6:
- Gladi lewat API Supabase (bukan SQL langsung) supaya RLS, RPC, dan login OTP ikut teruji seperti di HP asli.
- Ikon digambar sendiri lewat script tanpa logo (kartu juga netral, sesuai jawaban pemilik ke M3).

### Status deploy (23 Des 2026, disetujui pemilik)
- **Supabase remote** proyek `QR-invitation` (ref `vphtvjkooufuawsovixt`, Singapura): migrasi 0001, 0002, 0400, 0600, 0601 sudah diterapkan lewat Supabase MCP `apply_migration` (versi di riwayat migrasi remote berupa timestamp; sebelum memakai `supabase db push` jalankan `supabase migration repair`). Diverifikasi: RLS on di semua tabel, tidak ada policy `true`, anon tanpa hak tabel, checkins tidak bisa ditulis langsung, realtime guests+checkins, trigger 0600 ada. Uji fungsi dalam transaksi yang dibatalkan: lookup, check_in, jatah habis, paksa oleh bukan admin ditolak, insert langsung ditolak. Database masih kosong (0 acara, 0 tamu, 0 staff).
- Security Advisor tersisa: fungsi RPC bisa dipanggil user login (disengaja, tiap fungsi cek `is_staff()`); `rls_auto_enable` milik platform (event trigger, tidak bisa dipanggil lewat RPC).
- **Belum**: pengaturan Auth di dashboard (signup mati, template email berisi kode `{{ .Token }}`, Site URL, SMTP), akun admin/panitia, data acara, dan proyek Vercel. Lihat DEPLOY.md bagian 3–5.

### Langkah sebelum hari H
**Keputusan pemilik (secepatnya)**
1. ~~Pertanyaan terbuka~~: semua sudah dijawab pemilik 22 Des (kelebihan pax hanya admin; tamu hadir tidak bisa dihapus; akun panitia lewat SQL).
2. Setujui deploy dan migrasi remote. Ikuti `docs/DEPLOY.md`, termasuk SMTP sendiri supaya kode login terkirim.

**H-7 sampai H-3**
3. Deploy ke Vercel + Supabase remote (setelah disetujui). Jalankan pemeriksaan di DEPLOY.md bagian 6 di Android **dan** iPhone.
4. Buat akun admin dan semua panitia di remote, lalu pastikan tiap panitia bisa login dari HP-nya sendiri.
5. Impor daftar tamu asli, cek pratinjau, dan pastikan tidak ada nama `[CONTOH]` di remote.
6. Bagikan kartu QR (WA atau cetak). Untuk cetak: kertas A4, skala 100%.

**H-2 sampai H-1 (gladi di URL asli)**
7. Gladi dengan 3–5 kartu uji bertanda `[UJI]` di 2+ HP: scan, rombongan bertahap, walk-in, batal check-in, scan bersamaan. Cocokkan angka rekap di 2 HP.
8. Hapus tamu `[UJI]` beserta check-in-nya, lalu pastikan rekap kembali 0.
9. Bagikan `docs/PANDUAN-PANITIA.md` (cetak 1 lembar per meja pintu) dan isi nomor admin di bagian akhirnya.
10. Cek sinyal/Wi-Fi di titik pintu. Kalau lemah, siapkan hotspot cadangan.

**Hari H, sebelum pintu dibuka**
11. Semua HP: login, "Tambahkan ke layar utama", buka Scan, izinkan kamera, naikkan volume, baterai penuh + power bank.
12. **Scan pemanasan**: tiap HP memindai 1 kartu uji lalu membatalkannya, supaya scan pertama tamu tidak lambat.
13. Admin standby dengan akun admin (untuk kelebihan pax dan pembatalan check-in lama).
14. Ekspor CSV rekap sebagai cadangan sebelum pintu dibuka, lalu setiap ±1 jam.

**Setelah acara**
15. Ekspor CSV final, cabut akses panitia (hapus baris `staff`), dan hapus data tamu sesuai kebijakan privasi (lihat DEPLOY.md bagian 8).

## M3: Kode dan kartu QR + lembar cetak (sesi M3, berjalan paralel)
Status: **selesai di lingkungan lokal**, termasuk uji ujung ke ujung di aplikasi. Yang tersisa hanya uji manual dengan HP dan printer sungguhan (lihat "Sisa").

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

Uji ujung ke ujung (22 Des 2026, server dev bersama + Supabase lokal, 101 tamu contoh dari impor M2):
- Skrip CDP di Chrome headless: login admin@contoh.test (OTP dari Mailpit) → /tamu → buka tamu → "Unduh kartu" → PNG 1200×1600 terunduh. PNG itu di-decode jsQR menjadi `CHK:3K6JDJ`, sama dengan `guests.code` di database, dan tetap terbaca setelah diperkecil ke 300×400.
- Kartu memakai nama acara dan teks instruksi dari tabel `events` (pengaturan acara).
- "Bagikan ke WA" untuk tamu tanpa nomor: `wa.me/?text=…` berisi undangan, kode, dan pax/meja. Tamu dengan nomor dicakup test unit (`wa.me/62…`).
- /tamu/cetak: 101 kartu → 9 halaman A4 (12 × 8 + 5), PDF dari Chrome rapi, garis potong benar, nav tidak ikut tercetak, tanpa error konsol.

Audit tampilan M6 (setelah commit 5679549): /tamu/cetak lolos di layar 360px untuk admin dan panitia, mode terang dan gelap. Halaman tidak bisa digeser ke samping, target sentuh ≥44px, dan kontras memenuhi AA. Pratinjau A4 di layar diperkecil (`zoom`, hanya @media screen); ukuran cetak tidak berubah. Hijau tombol WA diganti ke #0f7a35 (5,45:1).

Sisa (manual, butuh perangkat sungguhan):
1. Scan kartu yang diunduh dengan HP lain (kamera bawaan atau /scan).
2. Cetak /tamu/cetak di printer sungguhan (A4, skala 100%), ukur kartu 5,25 × 7 cm, lalu scan hasil cetakannya.
3. Tekan "Bagikan ke WA" di HP untuk tamu yang punya nomor.


## M4: Scanner + check-in + walk-in (sesi M4)
Status: **selesai di lingkungan lokal**. Alur pintu sudah diuji ujung ke ujung di Chrome dengan kamera palsu. Yang tersisa adalah uji di Android dan iPhone sungguhan (lihat `docs/M4-uji-hp.md`).

Sudah ada:
- Migrasi `0400_m4_scan_checkin.sql`:
  - `check_in(p_code, p_pax, p_allow_over, p_request_id)`: security definer, cek `is_staff()`, **mengunci baris tamu (`for update`)** supaya dua HP tidak bisa melebihi jatah, idempoten lewat `request_id` (unik), menolak pax < 1. Kelebihan pax hanya diterima kalau `p_allow_over` **dan** `is_admin()`, lalu ditandai `is_over_quota`.
  - `lookup_code(text)`: status tamu + riwayat check-in untuk layar scan, tanpa No. WA. NULL = kode tidak dikenal.
  - `walk_in(nama, pax, meja, request_id)`: membuat reservasi `is_walkin` yang langsung hadir, dengan kode dari `gen_guest_code()`.
  - `void_checkin(id)`: membatalkan check-in (mengisi `voided_at` dan `voided_by`). Reservasi walk-in yang tidak punya check-in aktif lagi ikut dihapus.
  - `gen_guest_code()` (alfabet 31 simbol, acak pgcrypto) menjadi default `guests.code`; `normalize_code()` membuang `CHK:`, spasi, dan mengubah ke huruf besar.
  - `insert/update/delete` pada `checkins` dicabut dari anon dan authenticated. Semua tulis wajib lewat fungsi di atas.
- `/scan` (`src/app/scan/ScanClient.tsx`, `src/lib/scan/*`):
  - Kamera belakang menyala otomatis dengan bingkai bidik. Pembaca QR memakai `BarcodeDetector`, dengan cadangan `jsqr` (iPhone Safari). Kamera mati saat pindah halaman, saat tab atau layar disembunyikan, dan saat `pagehide`; menyala lagi saat kembali.
  - Cadangan: ketik kode (menerima huruf kecil dan `CHK:`) dan "Ambil foto QR" (`capture=environment`).
  - Empat kondisi: hijau "Undangan valid", biru "Sebagian sudah masuk" (dengan riwayat "2 pax masuk 18.42 · total 2 dari 4"), kuning "Jatah habis", merah "Kode tidak dikenal" (dengan tombol "Catat sebagai walk-in"). Stepper bawaan = sisa pax.
  - Kelebihan pax: admin bisa menaikkan stepper melewati sisa, lalu muncul dialog konfirmasi dan entri ditandai "kelebihan". Panitia biasa dibatasi sampai sisa pax dan diminta memanggil admin.
  - Scan sama dalam 4 detik diabaikan. Jendelanya bergeser: QR yang terus di depan kamera tidak memicu ulang.
  - Bunyi (WebAudio, dibuka saat sentuhan pertama untuk iOS) dan getar (Android) untuk detect/ok/peringatan/galat.
  - Daftar "Baru masuk" 8 terakhir (realtime, dimuat ulang 1,5 detik setelah langganan aktif) dan tombol "Batalkan: <nama>" untuk check-in terakhir dari HP ini.
  - Form walk-in: nama, pax (stepper), meja opsional (dipisah koma).
  - Kalau konfirmasi ditolak MELEBIHI_JATAH karena HP lain baru check-in tamu yang sama, kartu dimuat ulang dengan sisa terbaru dan pesan "Data baru berubah". Kalau jaringan putus, "coba lagi" memakai request id yang sama sehingga tidak tercatat dobel.

Test:
- `tests/db/check_in.test.ts` (23 test): kondisi dasar, kelebihan (panitia ditolak, admin lolos), kode tidak dikenal, pax tidak valid, idempoten, lookup, void, walk-in, RLS/anon/bukan panitia, format kode. **Race condition:**
  1. A memegang kunci (transaksi belum commit), B memindai QR yang sama. Diperiksa bahwa B benar-benar menunggu kunci (`pg_stat_activity` pid B = `Lock`), lalu ditolak MELEBIHI_JATAH setelah A commit.
  2. Dua scan penuh bersamaan: tepat satu yang berhasil.
  3. 12 koneksi sekaligus masing-masing 1 pax pada jatah 8: tepat 8 masuk.
  4. Dua konfirmasi kelebihan oleh admin bersamaan: keduanya masuk, yang kedua ditandai.
  5. Request id yang sama dikirim bersamaan dari dua koneksi: tercatat sekali.
  Test berhenti dengan pesan jelas kalau DB yang tersambung bukan DB proyek ini (pengaman port).
- `tests/unit/scan-logic.test.ts` (8 test): normalisasi kode, klasifikasi 4 kondisi, stepper, deduper 4 detik, pesan galat.
- Uji ujung ke ujung (Chrome headless milik sistem, viewport 390×844, kamera palsu berupa video Y4M berisi QR, server dev bersama + Supabase lokal, login OTP lewat Mailpit, data `[CONTOH E2E]` dihapus setelahnya): **15/15 lulus**. Yang dicakup: kamera otomatis membaca QR (jalur jsQR, sama dengan iPhone), stepper = sisa, konfirmasi 2 dari 4, QR yang tetap terlihat tidak memicu ulang, ketik kode → sebagian, panitia tidak bisa melebihi, jatah habis, kode tidak dikenal → walk-in (meja B2, 3 pax), batal walk-in, kamera mati setelah pindah ke /tamu, dan admin menambah kelebihan pax dengan konfirmasi.

Hasil terakhir: typecheck dan lint bersih; `npm test` 89/89; `npm run test:db` 64/64 (5 file) saat dijalankan sendiri. Kalau dijalankan bersamaan dengan sesi lain, sempat ada timeout karena koneksi DB menumpuk. Sekarang koneksi test M4 ditutup setiap selesai satu test.

Keputusan M4:
- Kelebihan pax **hanya admin**. Sudah diputuskan pemilik 22 Des 2026 (PRD 6.3 dan 8.2 sekarang sama).
- "Batalkan" hanya untuk check-in terakhir yang dibuat HP ini (bukan HP lain), supaya panitia di pintu lain tidak saling membatalkan.
- Membatalkan check-in walk-in sekaligus menghapus reservasi walk-in-nya (sama seperti prototipe), supaya rekap walk-in tidak berisi reservasi 0 pax.
- Walk-in dicatat ke acara pertama (`events` urut `created_at`), sesuai "satu instalasi = satu acara" di v1.
- Konfirmasi memakai `<dialog>` di halaman, bukan `window.confirm`.

Cek ulang kamera (22 Des 2026, atas permintaan pemilik). Perbaikan di `useQrCamera.ts` dan `decoder.ts`:
- Matikan lalu nyalakan kamera dengan cepat bisa membuat dua loop pembaca berjalan bersamaan (tick lama masih menunggu `detect`). Sekarang tiap nyala/mati menaikkan nomor generasi, dan tick atau start lama berhenti sendiri.
- Kalau kamera dimatikan atau halaman disembunyikan saat masih menunggu `play()`/decoder, status tidak lagi keliru menjadi "on".
- Kamera yang terputus (track `ended`, misalnya dipakai aplikasi lain) kini menampilkan "Kamera terputus" dan tombol nyalakan lagi, bukan layar beku.
- `pagehide` mengubah status ke idle, dan kembali lewat tombol back (bfcache iOS, `pageshow` persisted) menyalakan kamera lagi.
- jsQR hanya membaca kotak tengah frame (bagian yang terlihat di layar persegi dan tempat bingkai bidik). Resolusi QR jadi sekitar 1,8 kali, sehingga QR yang kecil atau jauh lebih mudah terbaca di iPhone.
- Video disembunyikan dengan `opacity-0` (bukan `display:none`) selama menyala, karena Safari bisa tidak memutar video yang `display:none`.
- Uji ujung ke ujung sekarang 17/17 lulus. Tambahan: matikan/nyalakan 4 kali cepat lalu tidak ada kamera tersisa, dan setelah nyala lagi hanya 1 kamera aktif.
- Sesi M3 juga memastikan kartu QR M3 terbaca di /scan (kamera, kartu miring 8–10°, jsQR) dan lewat "Ambil foto QR".

Cara menguji:
1. Otomatis: `npm test`, `npm run test:db` (jalankan saat sesi lain tidak sedang memakai DB).
2. Di HP: ikuti `docs/M4-uji-hp.md` (HTTPS lewat tunnel `cloudflared`, berisi 13 langkah uji untuk Android dan iPhone).

Sisa:
1. Uji di Android Chrome dan iPhone Safari sungguhan (izin kamera, bunyi, getar, foto QR, dua HP bersamaan).
2. Opsional: kurangi bias kecil pemilihan karakter di `gen_guest_code` (256 mod 31, temuan M6) dengan rejection sampling. Perlu `db reset` lokal oleh M1.
