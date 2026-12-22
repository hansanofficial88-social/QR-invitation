import pg from "pg";

export const DB_URL =
  process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:55422/postgres";

/** User contoh dari supabase/seed/00_m1_dasar.sql. */
export const SEED_USERS = {
  admin: "00000000-0000-4000-8000-0000000000a1",
  panitia: "00000000-0000-4000-8000-0000000000b1",
} as const;

export type TestRole = "admin" | "panitia" | "anon" | { userId: string };

export function newClient() {
  return new pg.Client({ connectionString: DB_URL });
}

/**
 * Jalankan `fn` dalam satu transaksi sebagai role API Supabase
 * (authenticated dengan klaim JWT user seed, atau anon), lalu rollback.
 */
export async function withRole<T>(role: TestRole, fn: (db: pg.Client) => Promise<T>): Promise<T> {
  const db = newClient();
  await db.connect();
  try {
    await db.query("begin");
    if (role === "anon") {
      await db.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ role: "anon" }),
      ]);
      await db.query("set local role anon");
    } else {
      const sub = typeof role === "string" ? SEED_USERS[role] : role.userId;
      await db.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub, role: "authenticated" }),
      ]);
      await db.query("set local role authenticated");
    }
    return await fn(db);
  } finally {
    await db.query("rollback").catch(() => {});
    await db.end();
  }
}

/** Kode galat Postgres dari sebuah promise query (mis. '42501' = izin ditolak). */
export async function pgErrorCode(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return (e as { code?: string }).code ?? "unknown";
  }
}
