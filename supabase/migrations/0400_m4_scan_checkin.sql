-- M4: scanner pintu, check-in, walk-in, batal check-in.
--
-- Prinsip:
-- * Semua penulisan ke `checkins` lewat fungsi di file ini. Client tidak boleh
--   insert/update `checkins` langsung (RLS hanya mengizinkan baca).
-- * Butuh is_staff()/is_admin() dari migrasi M1 (0002_m1_perbaikan_skema.sql).
-- * Kelebihan pax (p_allow_over) hanya diterima dari admin (PRD 6.3). Panitia
--   biasa yang mengirim p_allow_over tetap ditolak MELEBIHI_JATAH.
-- * `check_in` mengunci baris tamu (`for update`), jadi dua HP yang memindai
--   QR yang sama bersamaan tidak bisa melebihi jatah tanpa konfirmasi.
-- * Penulisan idempoten lewat `p_request_id`: kalau client mengirim ulang
--   permintaan yang sama (mis. jaringan putus lalu coba lagi), hasilnya baris
--   yang sama, tidak tercatat dobel.
--
-- Kode galat (dibaca client dari `error.message`):
--   BUKAN_PANITIA, KODE_TIDAK_DIKENAL, PAX_TIDAK_VALID, MELEBIHI_JATAH,
--   NAMA_WAJIB, ACARA_BELUM_ADA, CHECKIN_TIDAK_ADA, SUDAH_DIBATALKAN

create extension if not exists pgcrypto with schema extensions;

alter table checkins add column if not exists request_id uuid unique;
alter table checkins add column if not exists voided_by uuid references auth.users(id);
create index if not exists checkins_recent_idx on checkins(scanned_at desc) where voided_at is null;

-- ---------------------------------------------------------------------------
-- Kode undangan: 6 karakter dari 31 simbol (tanpa 0/O, 1/I/L), acak kriptografis.
create or replace function gen_guest_code() returns text
language plpgsql volatile set search_path = public, extensions as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea; c text; i int;
begin
  loop
    b := gen_random_bytes(6);
    c := '';
    for i in 0..5 loop
      c := c || substr(alphabet, 1 + (get_byte(b, i) % 31), 1);
    end loop;
    exit when not exists (select 1 from guests where code = c);
  end loop;
  return c;
end $$;

alter table guests alter column code set default gen_guest_code();

-- Normalisasi isi QR / ketikan: buang prefiks CHK:, spasi, dan jadikan huruf besar.
create or replace function normalize_code(p_text text) returns text
language sql immutable as $$
  select upper(regexp_replace(regexp_replace(coalesce(p_text, ''), '^\s*CHK:', '', 'i'), '\s', '', 'g'))
$$;

-- ---------------------------------------------------------------------------
-- Lookup untuk layar scan: status tamu + riwayat check-in. NULL = kode tidak dikenal.
create or replace function lookup_code(p_code text) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'code', s.code, 'name', s.name, 'category', s.category,
    'pax', s.pax, 'pax_in', s.pax_in, 'pax_left', s.pax_left,
    'table_labels', to_jsonb(s.table_labels), 'note', s.note,
    'is_walkin', s.is_walkin, 'first_in_at', s.first_in_at,
    'history', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'pax_in', c.pax_in, 'scanned_at', c.scanned_at,
               'is_over_quota', c.is_over_quota) order by c.scanned_at)
      from checkins c where c.guest_id = s.id and c.voided_at is null), '[]'::jsonb)
  )
  from guest_status s
  where s.code = normalize_code(p_code)
$$;

-- ---------------------------------------------------------------------------
-- Check-in atomik.
drop function if exists check_in(text, int, boolean);

create or replace function check_in(
  p_code text,
  p_pax int,
  p_allow_over boolean default false,
  p_request_id uuid default null
) returns checkins
language plpgsql security definer set search_path = public as $$
declare g guests; used int; r checkins;
begin
  if not is_staff() then raise exception 'BUKAN_PANITIA'; end if;
  if p_pax is null or p_pax < 1 then raise exception 'PAX_TIDAK_VALID'; end if;

  -- Kunci baris tamu: check-in lain untuk tamu ini menunggu sampai transaksi selesai.
  select * into g from guests where code = normalize_code(p_code) for update;
  if not found then raise exception 'KODE_TIDAK_DIKENAL'; end if;

  -- Permintaan ulang dengan request_id yang sama: kembalikan hasil lama.
  if p_request_id is not null then
    select * into r from checkins where request_id = p_request_id;
    if found then return r; end if;
  end if;

  select coalesce(sum(pax_in), 0) into used
  from checkins where guest_id = g.id and voided_at is null;

  if used + p_pax > g.pax and not (coalesce(p_allow_over, false) and is_admin()) then
    raise exception 'MELEBIHI_JATAH' using detail = format('sisa=%s', greatest(g.pax - used, 0));
  end if;

  insert into checkins(guest_id, pax_in, is_over_quota, scanned_by, request_id)
  values (g.id, p_pax, used + p_pax > g.pax, auth.uid(), p_request_id)
  returning * into r;
  return r;
end $$;

-- ---------------------------------------------------------------------------
-- Walk-in: buat reservasi bertanda walk-in dan langsung catat hadir.
create or replace function walk_in(
  p_name text,
  p_pax int,
  p_tables text default null,
  p_request_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ev uuid; g guests; r checkins; labels text[];
begin
  if not is_staff() then raise exception 'BUKAN_PANITIA'; end if;
  if p_request_id is not null then
    select * into r from checkins where request_id = p_request_id;
    if found then
      select * into g from guests where id = r.guest_id;
      return jsonb_build_object('guest', to_jsonb(g), 'checkin', to_jsonb(r));
    end if;
  end if;
  if nullif(trim(coalesce(p_name, '')), '') is null then raise exception 'NAMA_WAJIB'; end if;
  if p_pax is null or p_pax < 1 then raise exception 'PAX_TIDAK_VALID'; end if;

  select id into ev from events order by created_at limit 1;
  if ev is null then raise exception 'ACARA_BELUM_ADA'; end if;

  select coalesce(array_agg(t), '{}') into labels
  from (select upper(trim(x)) t from unnest(string_to_array(coalesce(p_tables, ''), ',')) x) s
  where t <> '';

  insert into guests(event_id, name, pax, table_count, table_labels, is_walkin, note)
  values (ev, trim(p_name), p_pax, cardinality(labels), labels, true, 'Walk-in')
  returning * into g;

  insert into checkins(guest_id, pax_in, is_over_quota, scanned_by, request_id)
  values (g.id, p_pax, false, auth.uid(), p_request_id)
  returning * into r;

  return jsonb_build_object('guest', to_jsonb(g), 'checkin', to_jsonb(r));
end $$;

-- ---------------------------------------------------------------------------
-- Batalkan check-in (salah tekan). Walk-in yang tidak punya check-in aktif lagi
-- ikut dihapus, karena reservasinya hanya dibuat untuk check-in itu.
create or replace function void_checkin(p_checkin_id uuid) returns checkins
language plpgsql security definer set search_path = public as $$
declare r checkins; g guests;
begin
  if not is_staff() then raise exception 'BUKAN_PANITIA'; end if;
  select * into r from checkins where id = p_checkin_id;
  if not found then raise exception 'CHECKIN_TIDAK_ADA'; end if;
  -- Kunci tamu dulu supaya urutan kunci sama dengan check_in.
  select * into g from guests where id = r.guest_id for update;
  select * into r from checkins where id = p_checkin_id for update;
  if r.voided_at is not null then raise exception 'SUDAH_DIBATALKAN'; end if;

  update checkins set voided_at = now(), voided_by = auth.uid()
  where id = p_checkin_id returning * into r;

  if g.is_walkin and not exists (
    select 1 from checkins where guest_id = g.id and voided_at is null
  ) then
    delete from guests where id = g.id;
  end if;
  return r;
end $$;

-- ---------------------------------------------------------------------------
-- Hak akses: hanya panitia yang login.
revoke all on function check_in(text, int, boolean, uuid) from public, anon;
revoke all on function walk_in(text, int, text, uuid) from public, anon;
revoke all on function void_checkin(uuid) from public, anon;
revoke all on function lookup_code(text) from public, anon;
revoke all on function gen_guest_code() from public, anon;
grant execute on function check_in(text, int, boolean, uuid) to authenticated;
grant execute on function walk_in(text, int, text, uuid) to authenticated;
grant execute on function void_checkin(uuid) to authenticated;
grant execute on function lookup_code(text) to authenticated;
grant execute on function gen_guest_code() to authenticated;

-- checkins: client hanya boleh membaca. Tulis lewat fungsi di atas.
drop policy if exists "panitia baca/tulis checkins" on checkins;
-- (policy select checkins `using (is_staff())` sudah dibuat di migrasi M1)
revoke insert, update, delete on checkins from anon, authenticated;
