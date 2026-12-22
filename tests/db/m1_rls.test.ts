import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SEED_USERS, newClient, pgErrorCode, withRole } from "./helpers";

// User login yang BUKAN panitia (tidak ada di tabel staff).
const OUTSIDER = "00000000-0000-4000-8000-0000000000c1";
const EVENT_ID = "00000000-0000-4000-8000-00000000e001";

beforeAll(async () => {
  const db = newClient();
  await db.connect();
  const ok = await db.query("select to_regclass('public.staff') is not null as ok");
  if (!ok.rows[0].ok) throw new Error("Migrasi M1 belum diterapkan. Jalankan `npx supabase db reset`.");
  await db.query(
    `insert into auth.users (instance_id, id, aud, role, email, encrypted_password, created_at, updated_at)
     values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', 'luar@contoh.test', '', now(), now())
     on conflict (id) do nothing`,
    [OUTSIDER],
  );
  await db.end();
});

afterAll(async () => {
  const db = newClient();
  await db.connect();
  await db.query("delete from auth.users where id = $1", [OUTSIDER]);
  await db.end();
});

describe("M1: seed", () => {
  it("ada 1 acara contoh dan 2 panitia contoh", async () => {
    await withRole("admin", async (db) => {
      const ev = await db.query("select name from events where id = $1", [EVENT_ID]);
      expect(ev.rows[0].name).toMatch(/CONTOH/);
      const st = await db.query("select user_id, role from staff order by role");
      expect(st.rows).toEqual(
        expect.arrayContaining([
          { user_id: SEED_USERS.admin, role: "admin" },
          { user_id: SEED_USERS.panitia, role: "panitia" },
        ]),
      );
    });
  });
});

describe("M1: is_staff / is_admin", () => {
  it.each([
    ["admin", true, true],
    ["panitia", true, false],
    [{ userId: OUTSIDER }, false, false],
  ] as const)("%o → staff=%s admin=%s", async (role, staff, admin) => {
    await withRole(role, async (db) => {
      const r = await db.query("select is_staff() s, is_admin() a");
      expect(r.rows[0]).toEqual({ s: staff, a: admin });
    });
  });
});

describe("M1: RLS baca", () => {
  it("anon tidak bisa membaca tabel mana pun", async () => {
    for (const t of ["events", "guests", "checkins", "staff", "guest_status"]) {
      await withRole("anon", async (db) => {
        expect(await pgErrorCode(db.query(`select 1 from ${t} limit 1`))).toBe("42501");
      });
    }
  });

  it("user login yang bukan panitia tidak melihat data", async () => {
    await withRole({ userId: OUTSIDER }, async (db) => {
      expect((await db.query("select * from events")).rowCount).toBe(0);
      expect((await db.query("select * from staff")).rowCount).toBe(0);
    });
  });

  it("panitia bisa membaca acara dan daftar panitia", async () => {
    await withRole("panitia", async (db) => {
      expect((await db.query("select * from events")).rowCount).toBeGreaterThanOrEqual(1);
      expect((await db.query("select * from staff")).rowCount).toBeGreaterThanOrEqual(2);
      expect((await db.query("select * from guest_status")).rowCount).toBeGreaterThanOrEqual(0);
    });
  });
});

describe("M1: RLS tulis", () => {
  const insertGuest = `insert into guests (event_id, name, pax) values ($1, '[CONTOH] Tamu Uji', 2) returning id, code`;

  it("admin bisa menambah tamu dan kode dibuat otomatis", async () => {
    await withRole("admin", async (db) => {
      const r = await db.query(insertGuest, [EVENT_ID]);
      expect(r.rows[0].code).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/);
    });
  });

  it("panitia tidak bisa menambah, mengubah, atau menghapus tamu langsung", async () => {
    // Tiap percobaan di transaksi sendiri: galat membatalkan sisa transaksi.
    await withRole("panitia", async (db) => {
      expect(await pgErrorCode(db.query(insertGuest, [EVENT_ID]))).toBe("42501");
    });
    await withRole("panitia", async (db) => {
      expect((await db.query("update events set name = 'x' where id = $1", [EVENT_ID])).rowCount).toBe(0);
      expect((await db.query("delete from guests")).rowCount).toBe(0);
    });
  });

  it("panitia tidak bisa mengangkat dirinya jadi admin", async () => {
    await withRole("panitia", async (db) => {
      const r = await db.query("update staff set role = 'admin' where user_id = $1", [SEED_USERS.panitia]);
      expect(r.rowCount).toBe(0);
    });
  });

  it("tidak ada yang bisa menulis checkins langsung (harus lewat fungsi)", async () => {
    await withRole("admin", async (db) => {
      const g = await db.query(insertGuest, [EVENT_ID]);
      expect(
        await pgErrorCode(db.query("insert into checkins (guest_id, pax_in) values ($1, 1)", [g.rows[0].id])),
      ).toBe("42501");
    });
  });

  it("nama tamu tidak boleh kosong", async () => {
    await withRole("admin", async (db) => {
      expect(
        await pgErrorCode(db.query("insert into guests (event_id, name, pax) values ($1, '   ', 1)", [EVENT_ID])),
      ).toBe("23514");
    });
  });

  it("updated_at berubah saat tamu diubah", async () => {
    await withRole("admin", async (db) => {
      const g = await db.query(insertGuest + ", updated_at", [EVENT_ID]);
      await db.query("select pg_sleep(0.01)");
      // now() sama dalam satu transaksi, jadi cek trigger lewat clock_timestamp di nilai lama.
      await db.query("update guests set updated_at = '2000-01-01' where id = $1", [g.rows[0].id]);
      const r = await db.query("select updated_at > '2000-01-02' as fresh from guests where id = $1", [g.rows[0].id]);
      expect(r.rows[0].fresh).toBe(true);
    });
  });
});
