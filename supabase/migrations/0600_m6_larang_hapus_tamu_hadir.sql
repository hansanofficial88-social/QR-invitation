-- M6: tamu yang sudah check-in tidak boleh dihapus (keputusan pemilik, 22 Des 2026).
--
-- Alasan: guests -> checkins memakai `on delete cascade`, jadi menghapus tamu yang
-- sudah hadir ikut menghapus riwayat check-in-nya dan angka "pax hadir" di rekap
-- berkurang diam-diam.
--
-- Aturan:
-- * Berlaku untuk pengguna aplikasi (role `authenticated`, termasuk admin), lewat
--   jalur mana pun: tombol hapus di /tamu, API langsung, atau hapus acara (cascade).
-- * "Sudah check-in" = punya check-in yang belum dibatalkan. Tamu yang semua
--   check-in-nya sudah dibatalkan boleh dihapus. Batalkan dulu check-in-nya kalau
--   memang salah input.
-- * Jalur perawatan server (service_role, koneksi pemilik database tanpa SET ROLE) tidak dibatasi, untuk
--   membersihkan data uji dan menghapus data setelah acara (DEPLOY.md bagian 8).
-- * Fungsi void_checkin (security definer, berjalan sebagai pemilik) tetap bisa
--   menghapus reservasi walk-in setelah check-in terakhirnya dibatalkan.
--
-- Kode galat untuk client: TAMU_SUDAH_CHECKIN

create or replace function guard_hapus_tamu_hadir() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Pakai setelan `role` (yang di-set PostgREST per permintaan), bukan current_user:
  -- saat hapus acara memicu cascade, Postgres menjalankan penghapusan sebagai pemilik
  -- tabel (current_user = postgres), sedangkan `role` tetap 'authenticated'.
  if (current_setting('role', true) in ('authenticated', 'anon') or current_user in ('authenticated', 'anon'))
     and exists (select 1 from checkins where guest_id = old.id and voided_at is null) then
    raise exception 'TAMU_SUDAH_CHECKIN'
      using detail = format('Tamu %s sudah check-in. Batalkan check-in-nya dulu kalau memang salah input.', old.code);
  end if;
  return old;
end $$;

revoke all on function guard_hapus_tamu_hadir() from public, anon, authenticated;

create trigger guests_larang_hapus_hadir
  before delete on guests
  for each row execute function guard_hapus_tamu_hadir();
