// Test fungsi database M4: check_in, lookup_code, walk_in, void_checkin.
// Butuh Supabase lokal (`npx supabase start`, lalu `npx supabase db reset`).
// Jalankan: npm run test:db
//
// Data di sini data CONTOH buatan test: event dan tamu dibuat di beforeAll
// dan dihapus lagi di afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { randomUUID } from "node:crypto";

// Port DB lokal proyek ini (lihat supabase/config.jsonc). Bisa ditimpa lewat env.
const DB_URL =
  process.env.SUPABASE_DB_URL ??
  "postgresql://postgres:postgres@127.0.0.1:55422/postgres";
const USER_ID = "00000000-0000-4000-8000-0000000004a4"; // panitia test M4
const ADMIN_ID = "00000000-0000-4000-8000-0000000004ad"; // admin test M4
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

let admin: Client;
let eventId: string;
const openClients: Client[] = [];

/** Koneksi baru yang bertindak sebagai panitia login (role authenticated + JWT). */
async function panitia(userId = USER_ID): Promise<Client> {
  const c = new Client({ connectionString: DB_URL });
  await c.connect();
  openClients.push(c);
  await c.query("set role authenticated");
  await c.query("select set_config('request.jwt.claims', $1, false)", [
    JSON.stringify({ sub: userId, role: "authenticated" }),
  ]);
  return c;
}

const adminUser = () => panitia(ADMIN_ID);

/** Kode acak unik untuk test supaya tidak bentrok dengan data contoh. */
function code(): string {
  let s = "";
  for (let i = 0; i < 6; i++)
    s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}

async function guest(pax: number, opts: { walkin?: boolean } = {}) {
  const c = code();
  const { rows } = await admin.query(
    `insert into guests(event_id, code, name, pax, is_walkin) values ($1, $2, $3, $4, $5) returning id, code`,
    [eventId, c, `[CONTOH TEST] Tamu ${c}`, pax, opts.walkin ?? false],
  );
  return rows[0] as { id: string; code: string };
}

async function paxIn(guestId: string): Promise<number> {
  const { rows } = await admin.query(
    `select coalesce(sum(pax_in),0)::int n from checkins where guest_id = $1 and voided_at is null`,
    [guestId],
  );
  return rows[0].n;
}

async function checkIn(
  c: Client,
  code: string,
  pax: number,
  allowOver = false,
  requestId: string | null = null,
) {
  const { rows } = await c.query(`select * from check_in($1, $2, $3, $4)`, [
    code,
    pax,
    allowOver,
    requestId,
  ]);
  return rows[0];
}

beforeAll(async () => {
  admin = new Client({ connectionString: DB_URL });
  await admin.connect();
  // Pengaman: pastikan ini DB proyek QR check-in (bukan stack Supabase proyek lain
  // yang kebetulan jalan di port yang sama) sebelum menulis apa pun.
  const guard = await admin.query(
    `select to_regclass('public.staff') is not null as staff,
            to_regprocedure('public.check_in(text,integer,boolean,uuid)') is not null as fn,
            to_regclass('public.guests') is not null as guests`,
  );
  const ok = guard.rows[0];
  if (!ok.staff || !ok.fn || !ok.guests) {
    await admin.end();
    throw new Error(
      `DB di ${DB_URL.replace(/:[^:@/]+@/, ":***@")} bukan DB QR check-in (tabel staff/guests atau fungsi check_in tidak ada). ` +
        "Jalankan `npx supabase start` + `npx supabase db reset` di proyek ini, atau set SUPABASE_DB_URL.",
    );
  }
  for (const [id, email, role] of [
    [USER_ID, "panitia-test-m4@contoh.test", "panitia"],
    [ADMIN_ID, "admin-test-m4@contoh.test", "admin"],
  ]) {
    await admin.query(
      `insert into auth.users(id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
       values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, '', now(), now(), now(), '{}', '{}')
       on conflict (id) do nothing`,
      [id, email],
    );
    await admin.query(
      `insert into staff(user_id, role) values ($1, $2) on conflict (user_id) do update set role = excluded.role`,
      [id, role],
    );
  }
  const { rows } = await admin.query(
    `insert into events(name) values ('[CONTOH TEST] Event M4') returning id`,
  );
  eventId = rows[0].id;
});

// Tutup koneksi tiap selesai test supaya tidak menumpuk sampai batas max_connections
// DB lokal (yang dipakai bersama test file lain).
async function closeClients() {
  const cs = openClients.splice(0);
  await Promise.all(cs.map((c) => c.end().catch(() => {})));
}
afterEach(closeClients);

afterAll(async () => {
  await closeClients();
  if (admin) {
    await admin.query(`delete from events where id = $1`, [eventId]);
    await admin.query(`delete from staff where user_id = any($1)`, [
      [USER_ID, ADMIN_ID],
    ]);
    await admin.end();
  }
});

describe("check_in: kondisi dasar", () => {
  it("valid: mencatat pax dan mengembalikan baris checkins", async () => {
    const g = await guest(8);
    const c = await panitia();
    const r = await checkIn(c, g.code, 8);
    expect(r.guest_id).toBe(g.id);
    expect(r.pax_in).toBe(8);
    expect(r.is_over_quota).toBe(false);
    expect(r.scanned_by).toBe(USER_ID);
    expect(await paxIn(g.id)).toBe(8);
  });

  it("menerima huruf kecil, spasi, dan prefiks CHK:", async () => {
    const g = await guest(2);
    const c = await panitia();
    await checkIn(c, ` chk:${g.code.toLowerCase()} `, 1);
    expect(await paxIn(g.id)).toBe(1);
  });

  it("sebagian sudah masuk: rombongan boleh masuk bertahap sampai jatah habis", async () => {
    const g = await guest(8);
    const c = await panitia();
    await checkIn(c, g.code, 4);
    await checkIn(c, g.code, 4);
    expect(await paxIn(g.id)).toBe(8);
  });

  it("jatah habis: menolak dengan MELEBIHI_JATAH tanpa konfirmasi", async () => {
    const g = await guest(3);
    const c = await panitia();
    await checkIn(c, g.code, 3);
    await expect(checkIn(c, g.code, 1)).rejects.toThrow("MELEBIHI_JATAH");
    expect(await paxIn(g.id)).toBe(3);
  });

  it("kelebihan pax: panitia biasa tetap ditolak walau mengirim p_allow_over", async () => {
    const g = await guest(2);
    const c = await panitia();
    await checkIn(c, g.code, 2);
    await expect(checkIn(c, g.code, 1, true)).rejects.toThrow("MELEBIHI_JATAH");
    expect(await paxIn(g.id)).toBe(2);
  });

  it("kelebihan pax boleh masuk setelah dikonfirmasi admin, dan ditandai is_over_quota", async () => {
    const g = await guest(2);
    const c = await adminUser();
    await checkIn(c, g.code, 2);
    const r = await checkIn(c, g.code, 1, true);
    expect(r.is_over_quota).toBe(true);
    expect(await paxIn(g.id)).toBe(3);
  });

  it("kode tidak dikenal: KODE_TIDAK_DIKENAL", async () => {
    const c = await panitia();
    await expect(checkIn(c, "ZZZZ99", 1)).rejects.toThrow("KODE_TIDAK_DIKENAL");
  });

  it("pax 0 atau negatif ditolak", async () => {
    const g = await guest(2);
    const c = await panitia();
    await expect(checkIn(c, g.code, 0)).rejects.toThrow("PAX_TIDAK_VALID");
    await expect(checkIn(c, g.code, -1)).rejects.toThrow("PAX_TIDAK_VALID");
  });

  it("idempoten: request_id yang sama tidak tercatat dobel", async () => {
    const g = await guest(4);
    const c = await panitia();
    const req = randomUUID();
    const a = await checkIn(c, g.code, 2, false, req);
    const b = await checkIn(c, g.code, 2, false, req);
    expect(b.id).toBe(a.id);
    expect(await paxIn(g.id)).toBe(2);
  });
});

describe("check_in: dua scan bersamaan pada QR yang sama (race condition)", () => {
  it("scanner B menunggu kunci scanner A, lalu ditolak karena jatah sudah habis", async () => {
    const g = await guest(8);
    const a = await panitia();
    const b = await panitia();

    // Jangan pernah menggantung: kalau kunci tidak lepas dalam 10 detik, B gagal dengan jelas.
    await b.query("set statement_timeout = '10s'");
    const bPid = (await b.query("select pg_backend_pid() pid")).rows[0].pid as number;

    let bDone = false;
    let bResult: Promise<{ ok: true } | { ok: false; e: Error }> | null = null;

    // A memulai transaksi dan check-in 8 pax, tapi belum commit (kunci baris tamu dipegang).
    await a.query("begin");
    try {
      await checkIn(a, g.code, 8);

      // B memindai QR yang sama di saat bersamaan.
      bResult = checkIn(b, g.code, 8).then(
        () => ((bDone = true), { ok: true as const }),
        (e: Error) => ((bDone = true), { ok: false as const, e }),
      );

      // B harus tertahan menunggu kunci baris tamu, bukan langsung lolos membaca data lama.
      await new Promise((r) => setTimeout(r, 400));
      expect(bDone).toBe(false);
      const { rows } = await admin.query(
        `select wait_event_type from pg_stat_activity where pid = $1`,
        [bPid],
      );
      expect(rows[0]?.wait_event_type).toBe("Lock");

      await a.query("commit");
    } catch (e) {
      await a.query("rollback").catch(() => {});
      throw e;
    }
    const res = await bResult!;
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.e.message).toContain("MELEBIHI_JATAH");
    expect(await paxIn(g.id)).toBe(8);
  });

  it("dua scan penuh bersamaan: tepat satu berhasil", async () => {
    const g = await guest(8);
    const [a, b] = await Promise.all([panitia(), panitia()]);
    const results = await Promise.allSettled([
      checkIn(a, g.code, 8),
      checkIn(b, g.code, 8),
    ]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const fail = results.filter(
      (r) => r.status === "rejected",
    ) as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(fail).toHaveLength(1);
    expect(String(fail[0].reason.message)).toContain("MELEBIHI_JATAH");
    expect(await paxIn(g.id)).toBe(8);
  });

  it("12 HP memindai bersamaan masing-masing 1 pax pada jatah 8: tepat 8 masuk", async () => {
    const g = await guest(8);
    const clients = await Promise.all(
      Array.from({ length: 12 }, () => panitia()),
    );
    const results = await Promise.allSettled(
      clients.map((c) => checkIn(c, g.code, 1)),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(8);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(4);
    expect(await paxIn(g.id)).toBe(8);
  });

  it("dua scan bersamaan dengan konfirmasi kelebihan: keduanya masuk, yang kedua ditandai", async () => {
    const g = await guest(4);
    const [a, b] = await Promise.all([adminUser(), adminUser()]);
    const rs = await Promise.all([
      checkIn(a, g.code, 4, true),
      checkIn(b, g.code, 4, true),
    ]);
    expect(rs.map((r) => r.is_over_quota).sort()).toEqual([false, true]);
    expect(await paxIn(g.id)).toBe(8);
  });

  it("kirim ulang request yang sama bersamaan dari dua koneksi: tercatat sekali", async () => {
    const g = await guest(8);
    const [a, b] = await Promise.all([panitia(), panitia()]);
    const req = randomUUID();
    const rs = await Promise.all([
      checkIn(a, g.code, 3, false, req),
      checkIn(b, g.code, 3, false, req),
    ]);
    expect(rs[0].id).toBe(rs[1].id);
    expect(await paxIn(g.id)).toBe(3);
  });
});

describe("lookup_code", () => {
  it("mengembalikan status dan riwayat; NULL untuk kode tidak dikenal", async () => {
    const g = await guest(8);
    const c = await panitia();
    await checkIn(c, g.code, 4);
    const { rows } = await c.query(`select lookup_code($1) j`, [
      `CHK:${g.code}`,
    ]);
    expect(rows[0].j).toMatchObject({
      code: g.code,
      pax: 8,
      pax_in: 4,
      pax_left: 4,
    });
    expect(rows[0].j.history).toHaveLength(1);
    const none = await c.query(`select lookup_code('ZZZZ99') j`);
    expect(none.rows[0].j).toBeNull();
  });
});

describe("void_checkin (batalkan check-in terakhir)", () => {
  it("mengembalikan sisa pax dan tidak bisa dibatalkan dua kali", async () => {
    const g = await guest(4);
    const c = await panitia();
    const r = await checkIn(c, g.code, 3);
    await c.query(`select void_checkin($1)`, [r.id]);
    expect(await paxIn(g.id)).toBe(0);
    await expect(c.query(`select void_checkin($1)`, [r.id])).rejects.toThrow(
      "SUDAH_DIBATALKAN",
    );
    // Setelah batal, jatah penuh bisa dipakai lagi tanpa konfirmasi.
    await checkIn(c, g.code, 4);
    expect(await paxIn(g.id)).toBe(4);
  });
});

describe("walk_in", () => {
  it("membuat reservasi walk-in yang langsung hadir, dengan kode valid", async () => {
    const c = await panitia();
    const { rows } = await c.query(`select walk_in($1, $2, $3) j`, [
      "[CONTOH TEST] Walk-in Budi",
      3,
      "b2, c1",
    ]);
    const j = rows[0].j;
    expect(j.guest.is_walkin).toBe(true);
    expect(j.guest.table_labels).toEqual(["B2", "C1"]);
    expect(j.guest.code).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/);
    expect(j.checkin.pax_in).toBe(3);
    // Pastikan masuk ke event test supaya ikut terhapus di afterAll.
    await admin.query(`update guests set event_id = $1 where id = $2`, [
      eventId,
      j.guest.id,
    ]);
  });

  it("nama kosong ditolak", async () => {
    const c = await panitia();
    await expect(c.query(`select walk_in('  ', 1)`)).rejects.toThrow(
      "NAMA_WAJIB",
    );
  });

  it("membatalkan check-in walk-in ikut menghapus reservasi walk-in-nya", async () => {
    const c = await panitia();
    const { rows } = await c.query(`select walk_in($1, 2) j`, [
      "[CONTOH TEST] Walk-in Batal",
    ]);
    const { guest, checkin } = rows[0].j;
    await admin.query(`update guests set event_id = $1 where id = $2`, [
      eventId,
      guest.id,
    ]);
    await c.query(`select void_checkin($1)`, [checkin.id]);
    const left = await admin.query(`select 1 from guests where id = $1`, [
      guest.id,
    ]);
    expect(left.rowCount).toBe(0);
  });
});

describe("keamanan", () => {
  it("client login tidak bisa insert checkins langsung (harus lewat check_in)", async () => {
    const g = await guest(2);
    const c = await panitia();
    await expect(
      c.query(`insert into checkins(guest_id, pax_in) values ($1, 1)`, [g.id]),
    ).rejects.toThrow(/permission denied|row-level security/);
  });

  it("user login yang bukan panitia ditolak BUKAN_PANITIA", async () => {
    const g = await guest(2);
    const c = await panitia("00000000-0000-4000-8000-0000000004ff");
    await expect(checkIn(c, g.code, 1)).rejects.toThrow("BUKAN_PANITIA");
  });

  it("anon (tanpa login) tidak bisa memanggil check_in", async () => {
    const g = await guest(2);
    const c = new Client({ connectionString: DB_URL });
    await c.connect();
    openClients.push(c);
    await c.query("set role anon");
    await expect(checkIn(c, g.code, 1)).rejects.toThrow(/permission denied/);
  });

  it("gen_guest_code menghasilkan kode sesuai alfabet tanpa huruf mirip", async () => {
    const { rows } = await admin.query(
      `select gen_guest_code() c from generate_series(1, 200)`,
    );
    for (const r of rows) expect(r.c).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/);
  });
});
