// M6: tamu yang sudah check-in tidak boleh dihapus (migrasi 0600_m6_larang_hapus_tamu_hadir).
// Butuh Supabase lokal proyek ini. Jalankan: npm run test:db
// Data di sini data CONTOH buatan test dan dihapus lagi di afterAll.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

const DB_URL = process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:55422/postgres";
const PANITIA = "00000000-0000-4000-8000-0000000006b1";
const ADMIN = "00000000-0000-4000-8000-0000000006bd";
const TAG = "[CONTOH TEST M6 HAPUS]";

let su: Client;
let eventId: string;
const open: Client[] = [];

async function as(userId: string): Promise<Client> {
  const c = new Client({ connectionString: DB_URL });
  await c.connect();
  open.push(c);
  await c.query("set role authenticated");
  await c.query("select set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ sub: userId, role: "authenticated" }),
  ]);
  return c;
}

async function guest(pax = 2): Promise<{ id: string; code: string }> {
  const { rows } = await su.query(
    `insert into guests(event_id, name, pax) values ($1, $2, $3) returning id, code`,
    [eventId, `${TAG} Tamu`, pax],
  );
  return rows[0];
}

const exists = async (id: string) => ((await su.query(`select 1 from guests where id = $1`, [id])).rowCount ?? 0) > 0;

beforeAll(async () => {
  su = new Client({ connectionString: DB_URL });
  await su.connect();
  for (const [id, email] of [
    [PANITIA, "panitia-m6-hapus@contoh.test"],
    [ADMIN, "admin-m6-hapus@contoh.test"],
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
});

afterAll(async () => {
  await Promise.all(open.map((c) => c.end().catch(() => {})));
  if (su) {
    // Pemilik database (jalur perawatan) tetap boleh membersihkan, termasuk tamu yang sudah check-in.
    await su.query(`delete from events where id = $1`, [eventId]);
    await su.query(`delete from auth.users where id = any($1)`, [[PANITIA, ADMIN]]);
    await su.end();
  }
});

describe("hapus tamu yang sudah check-in", () => {
  it("admin tidak bisa menghapus tamu yang sudah check-in (TAMU_SUDAH_CHECKIN)", async () => {
    const g = await guest();
    const p = await as(PANITIA);
    await p.query(`select check_in($1, 1)`, [g.code]);
    const a = await as(ADMIN);
    await expect(a.query(`delete from guests where id = $1`, [g.id])).rejects.toThrow("TAMU_SUDAH_CHECKIN");
    expect(await exists(g.id)).toBe(true);
  });

  it("tamu yang sebagian rombongannya sudah masuk juga dilarang dihapus", async () => {
    const g = await guest(8);
    const p = await as(PANITIA);
    await p.query(`select check_in($1, 3)`, [g.code]);
    const a = await as(ADMIN);
    await expect(a.query(`delete from guests where id = $1`, [g.id])).rejects.toThrow("TAMU_SUDAH_CHECKIN");
  });

  it("admin tetap bisa menghapus tamu yang belum check-in", async () => {
    const g = await guest();
    const a = await as(ADMIN);
    const r = await a.query(`delete from guests where id = $1`, [g.id]);
    expect(r.rowCount).toBe(1);
    expect(await exists(g.id)).toBe(false);
  });

  it("setelah check-in dibatalkan, tamu boleh dihapus", async () => {
    const g = await guest();
    const p = await as(PANITIA);
    const ci = (await p.query(`select * from check_in($1, 2)`, [g.code])).rows[0];
    await p.query(`select void_checkin($1)`, [ci.id]);
    const a = await as(ADMIN);
    expect((await a.query(`delete from guests where id = $1`, [g.id])).rowCount).toBe(1);
  });

  it("hapus massal ikut ditolak kalau salah satu tamu sudah check-in (tidak ada yang terhapus)", async () => {
    const hadir = await guest();
    const belum = await guest();
    const p = await as(PANITIA);
    await p.query(`select check_in($1, 1)`, [hadir.code]);
    const a = await as(ADMIN);
    await expect(a.query(`delete from guests where id = any($1)`, [[hadir.id, belum.id]])).rejects.toThrow(
      "TAMU_SUDAH_CHECKIN",
    );
    expect(await exists(hadir.id)).toBe(true);
    expect(await exists(belum.id)).toBe(true);
  });

  it("admin tidak bisa menghapus acara yang tamunya sudah check-in (cascade ikut dijaga)", async () => {
    const ev = (await su.query(`insert into events(name) values ($1) returning id`, [`${TAG} Acara 2`])).rows[0].id;
    const { rows } = await su.query(`insert into guests(event_id, name, pax) values ($1, $2, 1) returning code`, [
      ev,
      `${TAG} Tamu acara 2`,
    ]);
    const p = await as(PANITIA);
    await p.query(`select check_in($1, 1)`, [rows[0].code]);
    const a = await as(ADMIN);
    await expect(a.query(`delete from events where id = $1`, [ev])).rejects.toThrow("TAMU_SUDAH_CHECKIN");
    await su.query(`delete from events where id = $1`, [ev]);
  });

  it("membatalkan check-in walk-in tetap menghapus reservasi walk-in-nya", async () => {
    const p = await as(PANITIA);
    const j = (await p.query(`select walk_in($1, 2) j`, [`${TAG} Walk-in`])).rows[0].j;
    await su.query(`update guests set event_id = $1 where id = $2`, [eventId, j.guest.id]);
    await p.query(`select void_checkin($1)`, [j.checkin.id]);
    expect(await exists(j.guest.id)).toBe(false);
  });
});
