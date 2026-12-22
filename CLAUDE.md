# QR Check-in Tamu

Web app check-in tamu undangan grand opening memakai QR code unik per reservasi.

## Baca dulu
- `docs/PRD.md`: kebutuhan lengkap, keputusan sementara, milestone M1 sampai M6
- `supabase/migrations/0001_init.sql`: skema awal (draf, tinjau sebelum dijalankan)
- `prototype/index.html`: draf UI satu file, hanya acuan tampilan dan alur (belum ada field meja)
- `data/tamu-template.csv`: format impor tamu

## Aturan kerja
- Kerjakan per milestone di PRD bagian 12, dan tanyakan dulu poin di "Pertanyaan terbuka" kalau memengaruhi pekerjaan.
- Antarmuka berbahasa Indonesia, mobile-first. Halaman `/scan` adalah prioritas utama.
- Check-in selalu lewat fungsi database `check_in`, jangan insert langsung dari client.
- Jangan simpan data pribadi di isi QR, cukup `CHK:<KODE>`.
- Daftar tamu asli belum ada. Pakai data contoh untuk pengujian dan tandai dengan jelas.
- Secret Supabase hanya di `.env.local`, jangan di-commit.

## Mode autopilot
Berlaku untuk semua sesi. Status terkini selalu ada di `docs/PROGRESS.md`; baca itu dulu di awal sesi.

- Kerjakan satu milestone per sesi. Kalau ada pilihan teknis kecil, ambil yang paling sederhana, lalu catat di `docs/PROGRESS.md`.
- Setelah tiap bagian selesai, jalankan typecheck, lint, dan test (`npm run typecheck`, `npm run lint`, `npm test`, `npm run test:db`). Perbaiki sampai lolos.
- Commit kecil-kecil dengan pesan yang jelas (bahasa Indonesia).
- Di akhir sesi, perbarui `docs/PROGRESS.md` dan tulis ringkasan: apa yang selesai, cara mengujinya, dan apa yang tersisa.

Wajib tanya dulu:
- Migrasi atau perubahan apa pun ke Supabase remote, dan deploy.
- Menghapus file atau data yang bukan buatan sesi ini.
- Keputusan yang mengubah PRD (fitur, alur, atau aturan pax/meja).
