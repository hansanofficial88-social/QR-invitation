# Progress

Diperbarui: 22 Desember 2026

## Milestone selesai
- **M1** (22 Des 2026): setup proyek, Supabase lokal, perbaikan skema, migrasi lokal, login panitia, layout mobile-first. Detail di bagian "M1" di bawah.
- **M2** (22 Des 2026): CRUD tamu, cari/filter, impor CSV/tempel dengan pratinjau, 100 tamu contoh. Detail di bagian "M2" di bawah.
- **M4** (22 Des 2026): halaman /scan, check-in atomik, walk-in, batal check-in, test race condition. Lolos di lokal; uji di HP sungguhan masih tersisa. Detail di bagian "M4" di bawah.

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
- Repo git dibuat di folder ini (`main`), identitas commit diset lokal di repo. Belum ada remote.
- Login memakai **kode OTP lewat email** (bagian dari opsi "magic link email" di PRD 8.4), bukan tautan, supaya bisa dipakai di HP tanpa pindah aplikasi. PIN acara tidak dibuat.
- Hanya user di tabel `staff` yang bisa membaca data. Login yang bukan panitia ditolak (signup mati, `shouldCreateUser: false`).
- Perbaikan skema dibuat sebagai migrasi baru (`0002`), bukan mengubah `0001`, supaya urutan dengan `0400_m4` jelas.
- Nomor migrasi per milestone: M1 0002–0099, M2 0200, M3 0300, M4 0400, M5 0500, M6 0600. Seed per file di `supabase/seed/*.sql`.
- Supabase lokal hemat memori: Studio, storage, edge runtime, analytics dimatikan di config. Versi image dipatok di `supabase/.temp/*-version` (tidak di-commit) supaya memakai image yang sudah ada; di mesin lain CLI akan mengunduh versi terbaru.
- `@types/node` dinaikkan ke ^24 (syarat vitest 5). Config vitest berekstensi `.mts`.
- Satu server dev bersama untuk semua sesi (memori mesin ±8 GB, sering tersisa < 500 MB).

## Masalah yang belum beres
- **Perlu keputusan pemilik (mengubah aturan PRD):**
  1. Siapa yang boleh memaksa tambah pax saat jatah habis? PRD 6.3 menulis "Admin", PRD 8.2 menulis "setelah panitia mengonfirmasi". Sekarang (0400_m4): **hanya admin**.
  2. Menghapus tamu yang sudah check-in ikut menghapus riwayat check-in-nya (`on delete cascade`), sehingga rekap pax hadir berkurang. Perlu dilarang, atau diganti hapus-lunak?
  3. Menambah akun panitia: belum ada layar. Sekarang lewat seed/SQL lokal. Perlu menu "Panitia" di /pengaturan (di luar PRD)?
- `npm run test:db` dari beberapa sesi bersamaan bisa timeout (DB lokal sama). Jalankan bergantian.
- `npm run build` lolos (22 Des, dijalankan sesi M5: 56 detik, 9 route, tanpa peringatan). Build itu memakai working tree yang masih berisi perubahan M2 yang belum di-commit; ulangi setelah semua sesi commit.
- Belum diuji di HP sungguhan; uji M1 dilakukan lewat HTTP dengan user-agent HP (ekstensi Chrome tidak tersambung).

## Langkah berikutnya
- Pemilik menjawab 3 pertanyaan di atas.
- Sesi M2–M6 menutup milestone masing-masing memakai server dev bersama (antrean M2 → M3 → M5 → M6).
- Setelah semua sesi selesai: `npm run build` sekali lagi dari tree yang bersih, lalu uji di HP sungguhan.

## M2: CRUD tamu + impor CSV (selesai)
Status: **selesai**. Semua kriteria PRD M2 terpenuhi dan diuji lewat UI.

Sudah ada:
- `src/lib/tamu/validate.ts`: validasi satu tamu (dipakai form dan impor). Nama dan pax wajib; jumlah meja bawaan 1; nomor meja dipisah koma/titik koma, huruf besar, unik; kategori baku (VIP/Mitra/Media/Umum) diseragamkan; No. WA dinormalkan (angka 0 depan yang dibuang Excel ditambahkan lagi dengan peringatan; angka ilmiah ditolak).
- `src/lib/tamu/import.ts`: parser CSV/tempelan tanpa dependensi. Pemisah koma, `;` (Excel Indonesia), atau tab (tempel dari Excel/Sheets) terdeteksi otomatis. Header opsional; tanpa header, kolom dibaca berurutan sesuai `data/tamu-template.csv`. Ada alias nama kolom. Maksimal 2000 baris sekali impor.
- `src/lib/tamu/api.ts`: list (view `guest_status`), tambah, edit, hapus, impor massal (satu insert, jadi atomik), dan realtime.
- `src/app/tamu/page.tsx` + `src/components/tamu/*`: daftar mobile-first; cari; filter status hadir/kategori/meja (memakai `filterRows` dari `src/lib/rekap.ts`); form tambah/edit; hapus dengan dialog konfirmasi (peringatan ekstra bila tamu sudah check-in); impor (unggah CSV atau tempel) dengan pratinjau, baris salah ditandai merah dan peringatan kuning, lalu konfirmasi sebelum simpan. Tulis hanya untuk admin, panitia hanya melihat.
- Integrasi M3: `KartuQrActions` di lembar edit, dan tautan "Cetak semua kartu" (`/tamu/cetak`) / "Cetak kartu (N)" saat filter aktif (id disimpan di `sessionStorage` dengan kunci `SELECTION_KEY`, lalu `/tamu/cetak?sel=1`; URL ratusan UUID kena error 431).
- `scripts/seed-tamu-contoh.mjs` → `data/tamu-contoh-100.csv` (100 tamu, deterministik). Penanda data contoh: nama diawali `[CONTOH]`, keterangan `DATA CONTOH`, No. WA blok palsu `08120000xxxx`. Opsi `--sql` menulis `supabase/seed/10_m2_tamu.sql`, tapi **tidak** dibuat secara bawaan supaya daftar tetap kosong untuk uji impor lewat UI.
- Test: `tests/unit/tamu-import.test.ts` (19 test) dan `tests/db/m2_tamu.test.ts` (5 test: impor 100 dengan kode unik, impor atomik, edit/hapus + cascade check-in, RLS panitia/anon). Test atomik menghitung baris bertanda unik, bukan total, supaya stabil saat file test lain berjalan paralel.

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

Pemeriksaan ulang ("apa yang kurang"), diperbaiki di f6abe90:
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
- Kelebihan pax **hanya admin** (PRD 6.3; masih menunggu jawaban pemilik, lihat "Perlu keputusan pemilik" no. 1).
- "Batalkan" hanya untuk check-in terakhir yang dibuat HP ini (bukan HP lain), supaya panitia di pintu lain tidak saling membatalkan.
- Membatalkan check-in walk-in sekaligus menghapus reservasi walk-in-nya (sama seperti prototipe), supaya rekap walk-in tidak berisi reservasi 0 pax.
- Walk-in dicatat ke acara pertama (`events` urut `created_at`), sesuai "satu instalasi = satu acara" di v1.
- Konfirmasi memakai `<dialog>` di halaman, bukan `window.confirm`.

Cara menguji:
1. Otomatis: `npm test`, `npm run test:db` (jalankan saat sesi lain tidak sedang memakai DB).
2. Di HP: ikuti `docs/M4-uji-hp.md` (HTTPS lewat tunnel `cloudflared`, berisi 13 langkah uji untuk Android dan iPhone).

Sisa:
1. Uji di Android Chrome dan iPhone Safari sungguhan (izin kamera, bunyi, getar, foto QR, dua HP bersamaan).
2. Opsional: kurangi bias kecil pemilihan karakter di `gen_guest_code` (256 mod 31, temuan M6) dengan rejection sampling. Perlu `db reset` lokal oleh M1.
