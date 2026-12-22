-- M1: perbaikan skema awal (0001) hasil review.
--
-- 1. Peran panitia: tabel `staff` (admin | panitia). Login saja tidak cukup;
--    hanya user yang terdaftar di `staff` yang bisa membaca data acara.
-- 2. RLS diperketat: baca untuk anggota staff, tulis events/guests hanya admin.
--    checkins hanya bisa dibaca; tulis lewat fungsi check_in/walk_in/void_checkin
--    (security definer, migrasi 0400).
-- 3. Fungsi check_in versi 0001 (security invoker) tidak aman setelah tulis
--    langsung ke checkins dicabut; versi final ada di 0400.
-- 4. Kerapian data: nama tidak boleh kosong, label meja dinormalisasi,
--    updated_at, satu acara per instalasi (v1) tetap memakai event_id.

-- ---------------------------------------------------------------------------
-- Peran
create table staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'panitia' check (role in ('admin', 'panitia')),
  display_name text,
  created_at timestamptz not null default now()
);

create or replace function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where user_id = auth.uid())
$$;

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff where user_id = auth.uid() and role = 'admin')
$$;

revoke all on function is_staff() from public, anon;
revoke all on function is_admin() from public, anon;
grant execute on function is_staff() to authenticated;
grant execute on function is_admin() to authenticated;

alter table staff enable row level security;
-- Setiap panitia boleh melihat daftar panitia (untuk menampilkan peran sendiri
-- dan siapa yang memindai). Hanya admin yang mengubah.
create policy "staff baca staff" on staff for select to authenticated using (is_staff());
create policy "admin kelola staff" on staff for all to authenticated
  using (is_admin()) with check (is_admin());

-- ---------------------------------------------------------------------------
-- Kerapian kolom guests
alter table guests
  add column updated_at timestamptz not null default now(),
  add constraint guests_name_not_blank check (length(trim(name)) > 0);
-- Aturan pax/meja tidak diubah (jumlah label meja boleh berbeda dari
-- table_count karena nomor meja opsional).

create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger guests_set_updated_at before update on guests
  for each row execute function set_updated_at();

create index guests_event_name_idx on guests(event_id, lower(name));
create index checkins_scanned_by_idx on checkins(scanned_by);

-- events: v1 satu acara, tetapi tetap simpan waktu ubah.
alter table events add column updated_at timestamptz not null default now();
create trigger events_set_updated_at before update on events
  for each row execute function set_updated_at();

-- View dibuat ulang supaya kolom baru (updated_at) ikut, dan kolom eksplisit.
drop view guest_status;
create view guest_status with (security_invoker = true) as
select g.id, g.event_id, g.code, g.name, g.pax, g.table_count, g.table_labels,
  g.category, g.phone, g.note, g.is_walkin, g.created_at, g.updated_at,
  coalesce(sum(c.pax_in) filter (where c.voided_at is null), 0)::int as pax_in,
  greatest(g.pax - coalesce(sum(c.pax_in) filter (where c.voided_at is null), 0), 0)::int as pax_left,
  min(c.scanned_at) filter (where c.voided_at is null) as first_in_at
from guests g left join checkins c on c.guest_id = g.id
group by g.id;

-- ---------------------------------------------------------------------------
-- RLS: ganti policy "authenticated using (true)" dari 0001.
drop policy "panitia baca/tulis events" on events;
drop policy "panitia baca/tulis guests" on guests;
drop policy if exists "panitia baca/tulis checkins" on checkins;

create policy "staff baca events" on events for select to authenticated using (is_staff());
create policy "admin tulis events" on events for insert to authenticated with check (is_admin());
create policy "admin ubah events" on events for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin hapus events" on events for delete to authenticated using (is_admin());

create policy "staff baca guests" on guests for select to authenticated using (is_staff());
create policy "admin tulis guests" on guests for insert to authenticated with check (is_admin());
create policy "admin ubah guests" on guests for update to authenticated using (is_admin()) with check (is_admin());
create policy "admin hapus guests" on guests for delete to authenticated using (is_admin());

create policy "staff baca checkins" on checkins for select to authenticated using (is_staff());
revoke insert, update, delete on checkins from anon, authenticated;

-- anon tidak boleh apa pun.
revoke all on events, guests, checkins, staff from anon;
revoke all on guest_status from anon;
-- Bawaan Supabase memberi truncate/references/trigger ke role API; TRUNCATE
-- melewati RLS, jadi cabut (pertahanan berlapis).
revoke truncate, references, trigger on events, guests, checkins, staff from anon, authenticated;

-- check_in versi 0001 (security invoker) tidak lagi bisa menulis karena hak
-- tulis checkins dicabut; cabut juga eksekusinya sampai 0400 menggantinya.
revoke all on function check_in(text, int, boolean) from public, anon, authenticated;
