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
