// Test database M2 (/tamu): impor massal, kode otomatis unik, RLS tulis admin saja, hapus.
// Butuh Supabase lokal. Jalankan: npm run test:db
// Semua data dibuat di dalam transaksi withRole dan di-rollback (data CONTOH buatan test).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseGuestImport } from "@/lib/tamu/import";
import { withRole } from "./helpers";

const CODE_RE = /^[A-HJ-KM-NP-Z2-9]{6}$/;

type Q = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }> };

async function firstEventId(c: Q): Promise<string> {
  const r = await c.query("select id from events order by created_at limit 1");
  expect(r.rows.length).toBe(1);
  return r.rows[0].id as string;
}

/** Sama seperti importGuests() di client: satu insert berisi semua baris. */
async function insertMany(c: Q, eventId: string, rows: ReturnType<typeof contoh>) {
  return c.query(
    `insert into guests (event_id, name, pax, table_count, table_labels, category, phone, note)
     select $1, x.name, x.pax, x.table_count, x.table_labels, x.category, x.phone, x.note
     from jsonb_to_recordset($2::jsonb) as x(name text, pax int, table_count int, table_labels text[], category text, phone text, note text)
     returning id, code`,
    [eventId, JSON.stringify(rows)],
  );
}

function contoh() {
  const t = readFileSync(join(__dirname, "../../data/tamu-contoh-100.csv"), "utf8");
  return parseGuestImport(t).rows.map((r) => r.data!);
}

describe("M2 tamu", () => {
  it("admin mengimpor 100 tamu contoh sekaligus; tiap tamu dapat kode 6 karakter unik", async () => {
    await withRole("admin", async (c: Q) => {
      const ev = await firstEventId(c);
      const rows = contoh();
      expect(rows).toHaveLength(100);
      const r = await insertMany(c, ev, rows);
      expect(r.rowCount).toBe(100);
      const codes = r.rows.map((x) => x.code as string);
      expect(codes.every((k) => CODE_RE.test(k))).toBe(true);
      expect(new Set(codes).size).toBe(100);
      const v = await c.query("select count(*)::int n, sum(pax)::int pax from guest_status where name like '[CONTOH] %'");
      expect(v.rows[0].n).toBeGreaterThanOrEqual(100);
    });
  });

  it("impor atomik: satu baris ditolak database, tidak ada yang tersimpan", async () => {
    await withRole("admin", async (c: Q) => {
      const ev = await firstEventId(c);
      // Hitung hanya baris bertanda unik: file test lain boleh commit tamu secara paralel.
      const tag = `[CONTOH] atomik-${Date.now()}-${Math.random().toString(36).slice(2)} `;
      const rows = contoh()
        .slice(0, 5)
        .map((r) => ({ ...r, name: tag + r.name }));
      rows[3] = { ...rows[3], pax: 0 };
      await c.query("savepoint s");
      await expect(insertMany(c, ev, rows)).rejects.toThrow(/pax/);
      await c.query("rollback to savepoint s");
      const after = await c.query("select count(*)::int n from guests where name like $1", [tag + "%"]);
      expect(after.rows[0].n).toBe(0);
    });
  });

  it("admin edit tanpa mengubah kode, lalu hapus tamu yang belum check-in (QR tidak berlaku lagi)", async () => {
    await withRole("admin", async (c: Q) => {
      const ev = await firstEventId(c);
      const g = (
        await c.query(
          "insert into guests (event_id, name, pax) values ($1, '[CONTOH] Uji Edit', 4) returning id, code",
          [ev],
        )
      ).rows[0];
      const u = await c.query(
        "update guests set name = '[CONTOH] Uji Edit 2', pax = 6, table_labels = '{A1,A2}', table_count = 2 where id = $1 returning code, pax",
        [g.id],
      );
      expect(u.rows[0]).toEqual({ code: g.code, pax: 6 });
      const d = await c.query("delete from guests where id = $1", [g.id]);
      expect(d.rowCount).toBe(1);
      const look = await c.query("select lookup_code($1) as r", [g.code]);
      expect(look.rows[0].r).toBeNull();
    });
  });

  it("tamu yang sudah check-in tidak bisa dihapus; setelah check-in dibatalkan boleh dihapus", async () => {
    await withRole("admin", async (c: Q) => {
      const ev = await firstEventId(c);
      const g = (
        await c.query(
          "insert into guests (event_id, name, pax) values ($1, '[CONTOH] Uji Hapus Hadir', 4) returning id, code",
          [ev],
        )
      ).rows[0];
      const ci = (await c.query("select (check_in($1, 2)).id as id", [g.code])).rows[0];
      await c.query("savepoint s");
      await expect(c.query("delete from guests where id = $1", [g.id])).rejects.toThrow(/TAMU_SUDAH_CHECKIN/);
      await c.query("rollback to savepoint s");
      // Masih utuh beserta check-in-nya
      const still = await c.query("select pax_in from guest_status where id = $1", [g.id]);
      expect(still.rows[0].pax_in).toBe(2);

      await c.query("select void_checkin($1)", [ci.id]);
      const d = await c.query("delete from guests where id = $1", [g.id]);
      expect(d.rowCount).toBe(1);
    });
  });

  it("panitia bisa membaca tapi tidak bisa menambah, mengubah, atau menghapus tamu", async () => {
    await withRole("panitia", async (c: Q) => {
      const ev = await firstEventId(c);
      await c.query("savepoint s");
      await expect(
        c.query("insert into guests (event_id, name, pax) values ($1, '[CONTOH] Tidak Boleh', 1)", [ev]),
      ).rejects.toThrow(/row-level security/);
      await c.query("rollback to savepoint s");
      const u = await c.query("update guests set pax = 99");
      expect(u.rowCount).toBe(0);
      const d = await c.query("delete from guests");
      expect(d.rowCount).toBe(0);
      await c.query("select count(*) from guest_status");
    });
  });

  it("anon tidak bisa membaca tamu", async () => {
    await withRole("anon", async (c: Q) => {
      await c.query("savepoint s");
      const r = await c.query("select count(*)::int n from guests").catch(() => ({ rows: [{ n: 0 }] }));
      expect(r.rows[0].n).toBe(0);
    });
  });
});
