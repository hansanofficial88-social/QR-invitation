// Test M5: dua perangkat panitia melihat angka rekap yang sama < 3 detik setelah scan.
// Mensimulasikan dua tab/HP dashboard (dua klien Supabase login sebagai panitia
// berbeda) yang berlangganan Realtime persis seperti useRekapData, lalu HP ketiga
// melakukan check-in lewat RPC check_in.
//
// Butuh Supabase lokal proyek ini (`npx supabase start` + `npx supabase db reset`).
// URL dan key diambil dari env (SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY) atau otomatis dari `npx supabase status -o env`.
// Jalankan: npm run test:db
//
// Data di sini data CONTOH buatan test, dihapus lagi di afterAll.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";
import { computeTotals, type GuestStatusRow } from "@/lib/rekap";

const TARGET_MS = 3000;

function localEnv(): { url: string; anon: string; service: string } {
  // .env.local (dibuat M1, tidak di-commit) berisi URL dan key stack lokal.
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  let url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  let anon = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) {
    const out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const env = Object.fromEntries(
      out.split(/\r?\n/).map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m![1], m![2]]),
    );
    url ??= env.API_URL;
    anon ??= env.ANON_KEY;
    service ??= env.SERVICE_ROLE_KEY;
  }
  if (!url || !anon || !service) throw new Error("Supabase lokal tidak ditemukan. Jalankan `npx supabase start`.");
  // Pengaman: hanya jalan di stack lokal, jangan pernah ke project remote.
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+/.test(url)) throw new Error(`Menolak menjalankan test di ${url}`);
  return { url, anon, service };
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } };

let env: ReturnType<typeof localEnv>;
let svc: SupabaseClient;
let eventId: string;
let createdEvent = false;
const userIds: string[] = [];
const guestIds: string[] = [];
const clients: SupabaseClient[] = [];

async function staffClient(role: "admin" | "panitia"): Promise<SupabaseClient> {
  const email = `contoh-m5-${randomUUID().slice(0, 8)}@test.local`;
  const password = `pw-${randomUUID()}`;
  const { data, error } = await svc.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  userIds.push(data.user.id);
  const ins = await svc.from("staff").insert({ user_id: data.user.id, role, display_name: "[CONTOH TEST M5]" });
  if (ins.error) throw ins.error;
  const c = createClient(env.url, env.anon, opts);
  const signIn = await c.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  c.realtime.setAuth(signIn.data.session.access_token);
  clients.push(c);
  return c;
}

async function rekapOf(c: SupabaseClient, ids: string[]) {
  const { data, error } = await c.from("guest_status").select("*").in("id", ids);
  if (error) throw error;
  return computeTotals((data ?? []) as GuestStatusRow[]);
}

/** Dashboard tiruan: berlangganan seperti useRekapData, catat kapan angka berubah. */
// Hanya event check-in untuk tamu test yang dihitung: sesi lain bisa sedang
// menjalankan test DB bersamaan dan ikut memicu event.
function dashboard(c: SupabaseClient, name: string, guestId: () => string | undefined) {
  let resolveReady!: () => void;
  const ready = new Promise<void>((r) => (resolveReady = r));
  const waiters: Array<(t: number) => void> = [];
  const channel: RealtimeChannel = c
    .channel(`rekap-test-${name}-${randomUUID()}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "checkins" }, (p) => {
      const row = (p.new ?? {}) as { guest_id?: string };
      if (row.guest_id !== guestId()) return;
      const t = performance.now();
      waiters.splice(0).forEach((w) => w(t));
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "guests" }, () => {})
    // SUBSCRIBED datang sebelum postgres_changes siap; tunggu konfirmasi server.
    .on("system", {}, (m: { extension?: string; status?: string }) => {
      if (m?.extension === "postgres_changes" && m.status === "ok") resolveReady();
    })
    .subscribe();
  return {
    ready,
    channel,
    nextChange: () =>
      new Promise<number>((resolve, reject) => {
        const to = setTimeout(() => reject(new Error(`${name}: tidak ada event realtime dalam 10 detik`)), 10_000);
        waiters.push((t) => {
          clearTimeout(to);
          resolve(t);
        });
      }),
  };
}

beforeAll(async () => {
  env = localEnv();
  svc = createClient(env.url, env.service, opts);
  const ev = await svc.from("events").select("id").order("created_at").limit(1).maybeSingle();
  if (ev.error) throw ev.error;
  if (ev.data) eventId = ev.data.id;
  else {
    const ins = await svc.from("events").insert({ name: "[CONTOH TEST M5] Acara" }).select("id").single();
    if (ins.error) throw ins.error;
    eventId = ins.data.id;
    createdEvent = true;
  }
}, 60_000);

afterAll(async () => {
  for (const c of clients) await c.removeAllChannels();
  if (guestIds.length) await svc.from("guests").delete().in("id", guestIds);
  if (createdEvent) await svc.from("events").delete().eq("id", eventId);
  for (const id of userIds) await svc.auth.admin.deleteUser(id); // staff ikut terhapus (cascade)
});

describe("rekap realtime M5", () => {
  it(`dua dashboard menampilkan angka yang sama < ${TARGET_MS} ms setelah scan`, async () => {
    // Berurutan: layanan auth lokal bisa menolak banyak pembuatan user sekaligus.
    const tabA = await staffClient("panitia");
    const tabB = await staffClient("panitia");
    const scanner = await staffClient("panitia");
    const admin = await staffClient("admin");

    // Tamu contoh dibuat admin lewat RLS (bukan service role) supaya jalur izin ikut teruji.
    const code = `M5${randomUUID().replace(/[^0-9]/g, "").slice(0, 4)}`.replace(/[01]/g, "7");
    const g = await admin
      .from("guests")
      .insert({ event_id: eventId, code, name: "[CONTOH TEST M5] Rombongan", pax: 5, table_count: 2, table_labels: ["T1", "T2"] })
      .select("id")
      .single();
    if (g.error) throw g.error;
    guestIds.push(g.data.id);

    const gid = () => guestIds[0];
    const a = dashboard(tabA, "A", gid);
    const b = dashboard(tabB, "B", gid);
    await Promise.all([a.ready, b.ready]);

    const before = await rekapOf(tabA, guestIds);
    expect(before.pax.present).toBe(0);

    const changedA = a.nextChange();
    const changedB = b.nextChange();
    const t0 = performance.now();
    const rpc = await scanner.rpc("check_in", { p_code: code, p_pax: 3, p_allow_over: false, p_request_id: randomUUID() });
    expect(rpc.error).toBeNull();

    // Setiap tab: terima event, lalu ambil ulang rekap (seperti useRekapData, tanpa debounce).
    const [ra, rb] = await Promise.all(
      [
        [changedA, tabA],
        [changedB, tabB],
      ].map(async ([p, c]) => {
        await p;
        const totals = await rekapOf(c as SupabaseClient, guestIds);
        return { totals, ms: performance.now() - t0 };
      }),
    );

    console.info(`Realtime M5: tab A ${ra.ms.toFixed(0)} ms, tab B ${rb.ms.toFixed(0)} ms`);
    expect(ra.totals).toEqual(rb.totals);
    expect(ra.totals.pax).toEqual({ invited: 5, present: 3, overQuota: 0 });
    expect(ra.totals.meja).toEqual({ booked: 2, filled: 2 });
    // Debounce di aplikasi 300 ms; pastikan masih di bawah target dengan debounce itu.
    expect(Math.max(ra.ms, rb.ms) + 300).toBeLessThan(TARGET_MS);
  }, 60_000);

  it("panitia tanpa peran admin tidak bisa mengubah pengaturan acara", async () => {
    const p = await staffClient("panitia");
    const { data, error } = await p.from("events").update({ name: "[CONTOH TEST M5] diretas" }).eq("id", eventId).select("id");
    // RLS: update tanpa izin tidak error, tapi tidak ada baris yang berubah.
    expect(error).toBeNull();
    expect(data).toEqual([]);
  }, 30_000);
});
