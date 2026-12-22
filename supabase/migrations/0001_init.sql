-- Skema awal QR Check-in Tamu. Draf: tinjau dulu sebelum dijalankan.

create table events (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  event_date date,
  venue text,
  card_text text,
  created_at timestamptz not null default now()
);

create table guests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  code text not null unique check (code ~ '^[A-HJ-KM-NP-Z2-9]{6}$'),
  name text not null,
  pax int not null check (pax > 0),
  table_count int not null default 1 check (table_count >= 0),
  table_labels text[] not null default '{}',
  category text,
  phone text,
  note text,
  is_walkin boolean not null default false,
  created_at timestamptz not null default now()
);
create index guests_event_idx on guests(event_id);

-- Satu baris per scan; rombongan bisa masuk bertahap
create table checkins (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references guests(id) on delete cascade,
  pax_in int not null check (pax_in > 0),
  is_over_quota boolean not null default false,
  scanned_at timestamptz not null default now(),
  scanned_by uuid references auth.users(id),
  voided_at timestamptz            -- diisi saat check-in dibatalkan
);
create index checkins_guest_idx on checkins(guest_id) where voided_at is null;

-- Status per tamu untuk scanner dan rekap
create view guest_status with (security_invoker = true) as
select g.*,
  coalesce(sum(c.pax_in) filter (where c.voided_at is null), 0) as pax_in,
  greatest(g.pax - coalesce(sum(c.pax_in) filter (where c.voided_at is null), 0), 0) as pax_left,
  min(c.scanned_at) filter (where c.voided_at is null) as first_in_at
from guests g left join checkins c on c.guest_id = g.id
group by g.id;

-- Check-in atomik: kunci baris tamu supaya dua scanner tidak melebihi jatah
create or replace function check_in(p_code text, p_pax int, p_allow_over boolean default false)
returns checkins language plpgsql security invoker as $$
declare g guests; used int; r checkins;
begin
  select * into g from guests where code = upper(p_code) for update;
  if not found then raise exception 'KODE_TIDAK_DIKENAL'; end if;
  select coalesce(sum(pax_in),0) into used from checkins where guest_id = g.id and voided_at is null;
  if used + p_pax > g.pax and not p_allow_over then raise exception 'MELEBIHI_JATAH'; end if;
  insert into checkins(guest_id, pax_in, is_over_quota, scanned_by)
  values (g.id, p_pax, used + p_pax > g.pax, auth.uid()) returning * into r;
  return r;
end $$;

-- RLS: hanya panitia yang login. Perketat per peran (admin/panitia) di M1.
alter table events enable row level security;
alter table guests enable row level security;
alter table checkins enable row level security;
create policy "panitia baca/tulis events" on events for all to authenticated using (true) with check (true);
create policy "panitia baca/tulis guests" on guests for all to authenticated using (true) with check (true);
create policy "panitia baca/tulis checkins" on checkins for all to authenticated using (true) with check (true);

alter publication supabase_realtime add table guests, checkins;
