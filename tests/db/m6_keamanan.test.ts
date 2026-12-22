// Audit keamanan M6: RLS tiap tabel dan pembagian peran admin vs panitia.
// Butuh Supabase lokal proyek ini (`npx supabase start` + `npx supabase db reset`).
// Jalankan: npm run test:db
//
// Matriks yang diuji (✓ boleh, ✗ ditolak):
//                     anon   login-bukan-staff   panitia   admin
//   baca events/guests  ✗        ✗ (0 baris)        ✓        ✓
//   tulis events        ✗        ✗                  ✗        ✓
//   tulis guests        ✗        ✗                  ✗        ✓
//   tulis checkins      ✗        ✗                  ✗        ✗  (hanya lewat fungsi)
//   baca/ubah staff     ✗        ✗                  baca     ✓
//
// Data di sini data CONTOH buatan test dan dihapus lagi di afterAll.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

const DB_URL = process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:55422/postgres";
const PANITIA = "00000000-0000-4000-8000-0000000006a1";
const ADMIN = "00000000-0000-4000-8000-0000000006ad";
const OUTSIDER = "00000000-0000-4000-8000-0000000006ff"; // login, tapi tidak ada di staff
const TAG = "[CONTOH TEST M6]";

let su: Client;
let eventId: string;
let guestId: string;
let guestCode: string;
const open: Client[] = [];

async function as(who: "anon" | string): Promise<Client> {
  const c = new Client({ connectionString: DB_URL });
  await c.connect();
  open.push(c);
  if (who === "anon") {
    await c.query("set role anon");
  } else {
    await c.query("set role authenticated");
    await c.query("select set_config('request.jwt.claims', $1, false)", [
      JSON.stringify({ sub: who, role: "authenticated" }),
    ]);
  }
  return c;
}

const DENIED = /permission denied|row-level security|BUKAN_PANITIA/;

async function rows(c: Client, sql: string, params: unknown[] = []): Promise<number> {
  return (await c.query(sql, params)).rowCount ?? 0;
}

beforeAll(async () => {
  su = new Client({ connectionString: DB_URL });
  await su.connect();
  for (const [id, email] of [
    [PANITIA, "panitia-m6@contoh.test"],
    [ADMIN, "admin-m6@contoh.test"],
    [OUTSIDER, "bukan-staff-m6@contoh.test"],
  ]) {
    await su.query(
      `insert into auth.users(id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
       values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, '', now(), now(), now(), '{}', '{}')
       on conflict (id) do nothing`,
      [id, email],
    );
  }
  await su.query(
    `insert into staff(user_id, role, display_name) values ($1, 'panitia', $3), ($2, 'admin', $3)
     on conflict (user_id) do update set role = excluded.role`,
    [PANITIA, ADMIN, TAG],
  );
  eventId = (await su.query(`insert into events(name) values ($1) returning id`, [`${TAG} Acara`])).rows[0].id;
  const g = await su.query(
    `insert into guests(event_id, name, pax, phone) values ($1, $2, 2, '081200000000') returning id, code`,
    [eventId, `${TAG} Tamu`],
  );
  guestId = g.rows[0].id;
  guestCode = g.rows[0].code;
});

afterAll(async () => {
  await Promise.all(open.map((c) => c.end().catch(() => {})));
  if (su) {
    await su.query(`delete from events where id = $1`, [eventId]);
    await su.query(`delete from auth.users where id = any($1)`, [[PANITIA, ADMIN, OUTSIDER]]);
    await su.end();
  }
});

describe("struktur: RLS aktif dan tidak ada celah bawaan", () => {
  it("semua tabel di schema public memakai RLS", async () => {
    const { rows: r } = await su.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`,
    );
    expect(r.map((x) => x.relname)).toEqual([]);
  });

  it("tidak ada policy 'using (true)' untuk tabel data", async () => {
    const { rows: r } = await su.query(
      `select tablename, policyname from pg_policies
       where schemaname = 'public' and (qual = 'true' or with_check = 'true')`,
    );
    expect(r).toEqual([]);
  });

  it("view di public memakai security_invoker (RLS tabel asal tetap berlaku)", async () => {
    const { rows: r } = await su.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'v'
         and not coalesce(c.reloptions @> array['security_invoker=true'], false)`,
    );
    expect(r.map((x) => x.relname)).toEqual([]);
  });

  it("semua fungsi security definer di public mengunci search_path", async () => {
    const { rows: r } = await su.query(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef
         and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) cfg where cfg like 'search_path=%')`,
    );
    expect(r.map((x) => x.proname)).toEqual([]);
  });

  it("anon tidak bisa menjalankan fungsi security definer apa pun", async () => {
    const { rows: r } = await su.query(
      `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')`,
    );
    expect(r.map((x) => x.proname)).toEqual([]);
  });

  it("anon dan authenticated tidak punya hak TRUNCATE (TRUNCATE melewati RLS)", async () => {
    const { rows: r } = await su.query(
      `select c.relname, g.r from pg_class c join pg_namespace n on n.oid = c.relnamespace,
         lateral (values ('anon'), ('authenticated')) g(r)
       where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege(g.r, c.oid, 'truncate')`,
    );
    expect(r).toEqual([]);
  });
});

describe("anon (belum login)", () => {
  it("tidak bisa membaca tabel apa pun", async () => {
    const c = await as("anon");
    for (const t of ["events", "guests", "checkins", "staff", "guest_status"]) {
      await expect(c.query(`select 1 from ${t} limit 1`), t).rejects.toThrow(DENIED);
    }
  });

  it("tidak bisa memanggil fungsi check-in", async () => {
    const c = await as("anon");
    await expect(c.query(`select lookup_code($1)`, [guestCode])).rejects.toThrow(DENIED);
    await expect(c.query(`select check_in($1, 1)`, [guestCode])).rejects.toThrow(DENIED);
    await expect(c.query(`select walk_in('x', 1)`)).rejects.toThrow(DENIED);
  });
});

describe("login tapi bukan staff", () => {
  it("melihat 0 baris di semua tabel", async () => {
    const c = await as(OUTSIDER);
    for (const t of ["events", "guests", "checkins", "staff", "guest_status"]) {
      expect(await rows(c, `select 1 from ${t}`), t).toBe(0);
    }
  });

  it("lookup_code tidak membocorkan tamu", async () => {
    const c = await as(OUTSIDER);
    const { rows: r } = await c.query(`select lookup_code($1) j`, [guestCode]);
    expect(r[0].j).toBeNull();
  });

  it("tidak bisa menulis atau mendaftarkan diri sebagai staff", async () => {
    const c = await as(OUTSIDER);
    await expect(c.query(`insert into staff(user_id, role) values ($1, 'admin')`, [OUTSIDER])).rejects.toThrow(DENIED);
    await expect(c.query(`insert into guests(event_id, name, pax) values ($1, 'x', 1)`, [eventId])).rejects.toThrow(DENIED);
    await expect(c.query(`select check_in($1, 1)`, [guestCode])).rejects.toThrow(DENIED);
    await expect(c.query(`select walk_in('x', 1)`)).rejects.toThrow(DENIED);
  });
});

describe("panitia", () => {
  it("bisa membaca acara, tamu, check-in, dan daftar staff", async () => {
    const c = await as(PANITIA);
    expect(await rows(c, `select 1 from events where id = $1`, [eventId])).toBe(1);
    expect(await rows(c, `select 1 from guests where id = $1`, [guestId])).toBe(1);
    expect(await rows(c, `select 1 from guest_status where id = $1`, [guestId])).toBe(1);
    expect(await rows(c, `select 1 from staff where user_id = $1`, [PANITIA])).toBe(1);
  });

  it("tidak bisa menambah, mengubah, atau menghapus tamu", async () => {
    const c = await as(PANITIA);
    await expect(c.query(`insert into guests(event_id, name, pax) values ($1, 'x', 1)`, [eventId])).rejects.toThrow(DENIED);
    // UPDATE/DELETE yang diblokir RLS tidak error, tapi 0 baris berubah.
    expect(await rows(c, `update guests set pax = 99 where id = $1`, [guestId])).toBe(0);
    expect(await rows(c, `delete from guests where id = $1`, [guestId])).toBe(0);
    const { rows: r } = await su.query(`select pax from guests where id = $1`, [guestId]);
    expect(r[0].pax).toBe(2);
  });

  it("tidak bisa mengubah pengaturan acara", async () => {
    const c = await as(PANITIA);
    expect(await rows(c, `update events set name = 'diubah' where id = $1`, [eventId])).toBe(0);
    await expect(c.query(`insert into events(name) values ('x')`)).rejects.toThrow(DENIED);
  });

  it("tidak bisa menaikkan perannya sendiri jadi admin", async () => {
    const c = await as(PANITIA);
    expect(await rows(c, `update staff set role = 'admin' where user_id = $1`, [PANITIA])).toBe(0);
    await expect(c.query(`insert into staff(user_id, role) values ($1, 'admin')`, [OUTSIDER])).rejects.toThrow(DENIED);
    const { rows: r } = await su.query(`select role from staff where user_id = $1`, [PANITIA]);
    expect(r[0].role).toBe("panitia");
  });

  it("tidak bisa menulis checkins langsung, hanya lewat check_in", async () => {
    const c = await as(PANITIA);
    await expect(c.query(`insert into checkins(guest_id, pax_in) values ($1, 1)`, [guestId])).rejects.toThrow(DENIED);
    const r = (await c.query(`select * from check_in($1, 1)`, [guestCode])).rows[0];
    await expect(c.query(`update checkins set pax_in = 50 where id = $1`, [r.id])).rejects.toThrow(DENIED);
    await expect(c.query(`delete from checkins where id = $1`, [r.id])).rejects.toThrow(DENIED);
    await c.query(`select void_checkin($1)`, [r.id]);
  });

  it("tidak bisa mencatat kelebihan pax (hanya admin)", async () => {
    const c = await as(PANITIA);
    await expect(c.query(`select check_in($1, 3, true)`, [guestCode])).rejects.toThrow("MELEBIHI_JATAH");
  });
});

describe("admin", () => {
  it("bisa mengelola tamu, acara, dan staff", async () => {
    const c = await as(ADMIN);
    const ins = await c.query(`insert into guests(event_id, name, pax) values ($1, $2, 1) returning id`, [eventId, `${TAG} Tamu admin`]);
    expect(ins.rowCount).toBe(1);
    expect(await rows(c, `update guests set pax = 3 where id = $1`, [ins.rows[0].id])).toBe(1);
    expect(await rows(c, `delete from guests where id = $1`, [ins.rows[0].id])).toBe(1);
    expect(await rows(c, `update events set venue = 'Aula' where id = $1`, [eventId])).toBe(1);
    expect(await rows(c, `update staff set display_name = $2 where user_id = $1`, [PANITIA, TAG])).toBe(1);
  });

  it("tetap tidak bisa menulis checkins langsung", async () => {
    const c = await as(ADMIN);
    await expect(c.query(`insert into checkins(guest_id, pax_in) values ($1, 1)`, [guestId])).rejects.toThrow(DENIED);
  });
});

describe("data pribadi", () => {
  it("lookup_code untuk layar scan tidak mengirim nomor WA", async () => {
    const c = await as(PANITIA);
    const { rows: r } = await c.query(`select lookup_code($1) j`, [guestCode]);
    expect(r[0].j).not.toHaveProperty("phone");
  });

  it("kode undangan tidak memuat data pribadi (hanya 6 karakter acak)", async () => {
    const { rows: r } = await su.query(`select code from guests where id = $1`, [guestId]);
    expect(r[0].code).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/);
  });
});
