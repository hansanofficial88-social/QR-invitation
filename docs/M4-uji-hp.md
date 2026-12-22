# M4: cara menguji halaman /scan di HP

Kamera browser hanya bisa dipakai di **HTTPS** (atau `localhost`). Membuka `http://192.168.x.x:3000` dari HP tidak akan menyalakan kamera. Ada dua cara mendapat HTTPS saat pengembangan lokal.

Semua data di sini adalah **data contoh** dari `supabase/seed/*.sql`. Daftar tamu asli belum ada.

## 0. Siapkan laptop

```bash
npx supabase start          # stack lokal proyek ini (port 554xx, lihat supabase/config.jsonc)
npx supabase db reset       # terapkan migrasi + data contoh
npm install
npm run dev                 # http://localhost:3000
```

Isi `.env.local` (jangan di-commit):

```
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55421
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key dari `npx supabase status`>
```

## 1. Cara A, tunnel HTTPS (paling mudah, HP boleh beda jaringan)

Masalahnya: HP juga harus bisa menjangkau **Supabase** (API di port 55421), bukan hanya Next.js. Jadi buat dua tunnel:

```bash
# Terminal 1: tunnel untuk Supabase API
cloudflared tunnel --url http://127.0.0.1:55421
#   -> https://aaaa-bbbb.trycloudflare.com

# Terminal 2: jalankan Next.js dengan URL Supabase lewat tunnel
#   (PowerShell: $env:NEXT_PUBLIC_SUPABASE_URL="https://aaaa-bbbb.trycloudflare.com"; npm run dev)
NEXT_PUBLIC_SUPABASE_URL=https://aaaa-bbbb.trycloudflare.com npm run dev

# Terminal 3: tunnel untuk Next.js
cloudflared tunnel --url http://localhost:3000
#   -> https://cccc-dddd.trycloudflare.com   <- buka ini di HP
```

`cloudflared` bisa dipasang dengan `winget install Cloudflare.cloudflared`. Pengganti lain: `ngrok http 3000` (perlu akun gratis).

Untuk login OTP lewat tunnel, tambahkan URL tunnel Next.js ke `auth.additional_redirect_urls` di `supabase/config.jsonc`, lalu `npx supabase stop && npx supabase start`. Kode OTP bisa dilihat di Mailpit: http://127.0.0.1:55424.

> URL `trycloudflare.com` bersifat publik selama tunnel hidup. Matikan tunnel setelah selesai menguji, dan jangan memakainya dengan data tamu asli.

## 2. Cara B, HTTPS di jaringan Wi-Fi yang sama

```bash
npx next dev --experimental-https -H 0.0.0.0
```

Next.js membuat sertifikat lokal (mkcert). Buka `https://<IP-laptop>:3000` di HP lalu terima peringatan sertifikat. iPhone sering menolak sertifikat tak tepercaya untuk kamera, jadi untuk iPhone pakai Cara A. Supabase juga harus terjangkau dari HP, jadi set `NEXT_PUBLIC_SUPABASE_URL=http://<IP-laptop>:55421`. Panggilan dari halaman HTTPS ke API HTTP akan diblokir browser (mixed content), jadi pada praktiknya Cara A lebih andal.

## 3. QR untuk diuji

- Cetak atau tampilkan kartu QR dari halaman `/tamu` (M3) di layar laptop, lalu pindai dengan HP.
- Bisa juga membuat QR berisi `CHK:<KODE>` memakai generator QR apa saja, dengan kode dari data contoh (lihat tabel tamu di `/tamu` atau `select code, name, pax from guests` di Studio http://127.0.0.1:55423).

## 4. Daftar uji di pintu (Android Chrome dan iPhone Safari)

| # | Langkah | Hasil yang diharapkan |
|---|---|---|
| 1 | Buka `/scan` setelah login | Kamera belakang menyala sendiri dengan bingkai bidik. Di iPhone mungkin muncul izin kamera dulu. |
| 2 | Pindai QR tamu yang belum hadir | Kartu hijau "Undangan valid", nama, kategori, meja, jatah dan sisa pax. Stepper = sisa pax. Ada bunyi (dan getar di Android). |
| 3 | Kurangi stepper (mis. 8 jadi 4), Konfirmasi hadir | Kartu "Tercatat hadir", masuk ke daftar "Baru masuk". |
| 4 | Pindai QR yang sama lagi (jauhkan lalu dekatkan setelah lebih dari 4 detik) | "Sebagian sudah masuk", riwayat "4 pax masuk 18.42 · total 4 dari 8", stepper = 4. |
| 5 | Biarkan QR tetap di depan kamera | Tidak memicu ulang selama QR masih terlihat (jendela 4 detik). |
| 6 | Habiskan jatah, lalu pindai lagi | Kartu kuning "Jatah habis". Panitia biasa melihat pesan "panggil admin". Login sebagai admin bisa menambah pax lalu ada dialog konfirmasi, dan entri bertanda "kelebihan". |
| 7 | Ketik kode `ZZZZ99` | Kartu merah "Kode tidak dikenal" dengan tombol "Catat sebagai walk-in". |
| 8 | Walk-in: nama, pax 3, meja `B2` | Tercatat hadir dengan tanda walk-in. |
| 9 | Ketuk "Batalkan: …" lalu Ya | Check-in terakhir dari HP ini dibatalkan (walk-in ikut terhapus) dan hilang dari daftar. |
| 10 | "Ambil foto QR" | Kamera foto HP terbuka, QR di foto terbaca. |
| 11 | Dua HP memindai QR yang sama, keduanya menekan Konfirmasi hampir bersamaan dengan jumlah penuh | Satu tercatat. HP kedua menampilkan "Data baru berubah…" dengan sisa pax terbaru, tidak melebihi jatah. |
| 12 | Pindah ke halaman lain atau kunci layar | Lampu indikator kamera mati. Kembali ke `/scan` dan kamera menyala lagi. |
| 13 | Matikan Wi-Fi/data lalu tekan Konfirmasi | Pesan "Gagal terhubung…". Nyalakan lagi lalu tekan Konfirmasi: hanya tercatat sekali (request id sama). |

Catatan iPhone: Safari belum punya `BarcodeDetector`, jadi scanner otomatis memakai cadangan jsQR (tertulis "Pembaca QR: jsQR (cadangan)" di bawah tombol foto). Getar tidak didukung di iPhone, jadi umpan balik hanya berupa bunyi. Bunyi baru aktif setelah layar disentuh sekali.
