# Deploy: Vercel + Supabase remote

> **Belum dijalankan.** Dokumen ini hanya langkah-langkah. Sesuai CLAUDE.md, migrasi ke Supabase
> remote dan deploy **wajib disetujui pemilik dulu**. Jalankan sendiri, atau minta Claude menjalankannya
> langkah per langkah setelah Anda setuju.

Perkiraan waktu: 45–60 menit. Lakukan **paling lambat H-3** supaya masih ada waktu untuk gladi di URL asli.

## 0. Yang perlu disiapkan

- Akun Supabase dan akun Vercel (paket gratis cukup untuk satu acara).
- Repo ini di GitHub/GitLab (Vercel mengambil kode dari sana), atau Vercel CLI (`npx vercel`).
- Semua test lokal lolos: `npm run typecheck && npm run lint && npm test && npm run test:db`.
- Simulasi gladi lokal bersih: `npm run gladi`.
- Daftar email admin dan panitia.
- Layanan email SMTP sendiri (mis. Resend, Brevo, Mailgun). Lihat langkah 3: email bawaan Supabase
  dibatasi hanya beberapa email per jam, **tidak cukup** untuk login banyak panitia.

## 1. Buat project Supabase

1. Dashboard Supabase → **New project**.
   - Region: **Southeast Asia (Singapore)**, paling dekat dengan Indonesia.
   - Simpan password database di pengelola password, jangan di repo.
2. Catat **Project ref** (bagian URL dashboard `.../project/<ref>`).
3. **Settings → API**: catat **Project URL** dan **anon/publishable key**.
   **Jangan** salin service role / secret key ke mana pun selain pengelola password.

## 2. Jalankan migrasi ke remote  ⚠️ butuh persetujuan pemilik

```bash
npx supabase login
npx supabase link --project-ref <PROJECT_REF>

# Lihat dulu migrasi apa saja yang akan dijalankan, tanpa mengubah apa pun:
npx supabase db push --dry-run

# Kalau daftarnya benar (0001, 0002, 0400, ... sesuai folder supabase/migrations):
npx supabase db push
```

- **Jangan** pakai `--include-seed`. Seed lokal (`supabase/seed/*.sql`) berisi akun dan tamu **contoh**
  (`admin@contoh.test`, `[CONTOH] ...`) yang tidak boleh ada di database acara.
- **Jangan** jalankan `npx supabase db reset --linked`, karena itu menghapus seluruh database remote.
- Cek hasil: Dashboard → **Database → Tables**: `events`, `guests`, `checkins`, `staff` ada dan
  semuanya bertanda **RLS enabled**.
- Cek realtime: Dashboard → **Database → Publications → supabase_realtime** berisi `guests` dan `checkins`.
- Jalankan **Advisors → Security** di dashboard. Hasil yang diharapkan: tidak ada peringatan
  "RLS disabled" atau "policy always true".

## 3. Atur login (Auth)

Atur di Dashboard. Jangan pakai `supabase config push`, karena config lokal berisi URL `127.0.0.1`.

1. **Authentication → Sign In / Providers**
   - **Allow new users to sign up: OFF**. Hanya akun yang dibuat admin yang bisa masuk.
   - Email provider: ON. Confirm email: boleh ON (akun dibuat admin sudah terkonfirmasi).
2. **Authentication → URL Configuration**
   - Site URL: `https://<domain-vercel-anda>`
   - Redirect URLs: `https://<domain-vercel-anda>/**`
3. **Authentication → Emails → Templates → Magic Link**: salin isi `supabase/templates/magic_link.html`.
   Template ini menampilkan **kode 6 angka** (`{{ .Token }}`), yang dipakai halaman login.
   Login dengan kode lebih andal di HP daripada tautan, karena tautan sering terbuka di browser lain.
4. **Authentication → Emails → SMTP Settings**: isi SMTP sendiri. Tanpa ini Supabase hanya mengirim
   beberapa email per jam, dan panitia bisa gagal login saat hari H.
5. **Authentication → Rate Limits**: pastikan batas email OTP per jam cukup untuk jumlah panitia
   (mis. 30 per jam).

## 4. Buat akun admin dan panitia

1. Dashboard → **Authentication → Users → Add user → Create new user**: isi email, centang
   **Auto Confirm User**. Ulangi untuk tiap admin dan panitia.
2. Dashboard → **SQL Editor**, jadikan mereka anggota staff:

```sql
insert into public.staff (user_id, role, display_name)
select id, 'admin', 'Nama Admin' from auth.users where email = 'admin@domain-anda.com';

insert into public.staff (user_id, role, display_name)
select id, 'panitia', split_part(email, '@', 1) from auth.users
where email in ('panitia1@domain-anda.com', 'panitia2@domain-anda.com');
```

Akun yang tidak ada di tabel `staff` bisa menerima kode login tetapi tidak bisa membaca data apa pun.

Akun panitia **hanya dikelola lewat SQL** (keputusan pemilik, 22 Des 2026); tidak ada layar khusus di aplikasi. Perintah yang sering dipakai, jalankan di **SQL Editor**:

```sql
-- Lihat siapa saja yang punya akses
select u.email, s.role, s.display_name
from public.staff s join auth.users u on u.id = s.user_id
order by s.role, u.email;

-- Tambah 1 panitia (buat dulu user-nya di Authentication → Users, langkah 1)
insert into public.staff (user_id, role, display_name)
select id, 'panitia', 'Nama Panitia' from auth.users where email = 'panitia3@domain-anda.com';

-- Naikkan jadi admin / turunkan jadi panitia
update public.staff set role = 'admin'
where user_id = (select id from auth.users where email = 'panitia3@domain-anda.com');

-- Cabut akses (langsung tidak bisa membaca data; riwayat check-in-nya tetap tersimpan)
delete from public.staff
where user_id = (select id from auth.users where email = 'panitia3@domain-anda.com');
```

Email harus ditulis persis sama (huruf kecil). Kalau `insert` menghasilkan `INSERT 0 0`, artinya user dengan email itu belum dibuat di langkah 1.

## 5. Deploy ke Vercel  ⚠️ butuh persetujuan pemilik

1. Vercel → **Add New → Project** → impor repo ini. Framework: Next.js (terdeteksi otomatis).
2. **Environment Variables** (Production dan Preview):

| Nama | Nilai |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL dari langkah 1 |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon/publishable key dari langkah 1 |

   **Jangan** tambahkan service role key. Aplikasi tidak membutuhkannya, dan semua `NEXT_PUBLIC_*`
   ikut terkirim ke browser.
3. **Settings → Functions → Region**: `sin1` (Singapura), supaya dekat dengan database.
4. Deploy. Catat domainnya, lalu ulangi langkah 3.2 kalau domainnya berubah.

## 6. Pemeriksaan setelah deploy

Di HP Android **dan** iPhone, lewat jaringan seluler (bukan Wi-Fi kantor):

- [ ] Buka domain → diarahkan ke `/login`. Tanpa login, tidak ada data yang tampil.
- [ ] Login dengan kode email → masuk. Akun yang bukan staff → ditolak dengan pesan yang jelas.
- [ ] `/scan`: kamera menyala (wajib HTTPS), QR kartu contoh terbaca < 1 detik.
- [ ] "Tambahkan ke layar utama" muncul, dan ikon terbuka langsung ke halaman Scan.
- [ ] Dua HP membuka Rekap, satu HP check-in, angka di HP lain berubah < 3 detik.
- [ ] Panitia (bukan admin) tidak bisa menambah/mengubah tamu atau pengaturan.
- [ ] Buka `https://<domain>/manifest.webmanifest` → JSON manifest tampil.

Lalu impor daftar tamu asli, dan lakukan **gladi di URL asli** dengan 3–5 kartu tamu uji yang
ditandai `[UJI]`. Setelah gladi, batalkan check-in uji dan hapus tamu uji itu.
(`npm run gladi` sengaja hanya mau jalan di Supabase lokal.)

## 7. Kalau ada masalah

- **Kode baru bermasalah**: Vercel → Deployments → pilih deployment sebelumnya → **Promote to Production**.
  Tidak menyentuh database.
- **Migrasi bermasalah**: jangan reset database. Buat migrasi perbaikan baru, uji di lokal, lalu
  `db push` lagi (dengan persetujuan).
- **Panitia tidak menerima kode login**: cek Auth → Logs, kuota SMTP, dan folder spam. Cadangannya,
  admin bisa login di HP panitia.
- **Cadangan data**: sebelum dan sesudah acara, ekspor CSV dari halaman Rekap. Paket gratis Supabase
  tidak punya backup otomatis harian yang bisa dipulihkan sendiri.

## 8. Setelah acara

- Ekspor CSV rekap final.
- Matikan login panitia: hapus baris `staff` mereka, atau hapus user-nya.
- Kalau data tamu tidak dipakai lagi, hapus data (berisi nama dan nomor WA) sesuai kebijakan privasi Anda.
