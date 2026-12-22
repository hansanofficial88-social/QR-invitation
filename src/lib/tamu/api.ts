// Panggilan database untuk /tamu (M2). Tulis hanya bisa oleh admin (RLS di 0002_m1).
// Kode undangan dibuat database (default gen_guest_code()), tidak pernah di client.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import type { GuestStatusRow } from "@/lib/rekap";
import type { GuestInput } from "./validate";

let sb: SupabaseClient | null = null;
function db(): SupabaseClient {
  sb ??= createClient() as unknown as SupabaseClient;
  return sb;
}

export class DbError extends Error {}

function unwrap<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (res.error) throw new DbError(friendly(res.error));
  return res.data as T;
}

function friendly(e: { message: string; code?: string }): string {
  if (e.code === "42501" || /row-level security/i.test(e.message)) {
    return "Hanya admin yang boleh mengubah daftar tamu.";
  }
  if (/TAMU_SUDAH_CHECKIN/.test(e.message)) {
    return "Tamu ini baru saja check-in, jadi tidak bisa dihapus. Batalkan check-in-nya dulu kalau salah input.";
  }
  if (/guests_name_not_blank/.test(e.message)) return "Nama wajib diisi.";
  if (/pax/.test(e.message) && e.code === "23514") return "Pax minimal 1.";
  return e.message;
}

/** v1: satu instalasi = satu acara; pakai acara pertama. */
let eventIdCache: string | null = null;
async function eventId(): Promise<string> {
  if (eventIdCache) return eventIdCache;
  const rows = unwrap(
    await db().from("events").select("id").order("created_at", { ascending: true }).limit(1),
  ) as { id: string }[];
  if (!rows.length) throw new DbError("Belum ada acara. Isi dulu di halaman Pengaturan.");
  eventIdCache = rows[0].id;
  return eventIdCache;
}

export async function listGuests(): Promise<GuestStatusRow[]> {
  const rows = unwrap(
    await db().from("guest_status").select("*").order("created_at", { ascending: false }).limit(5000),
  ) as GuestStatusRow[];
  return rows;
}

export async function createGuest(g: GuestInput): Promise<{ id: string; code: string }> {
  const event_id = await eventId();
  return unwrap(await db().from("guests").insert({ ...g, event_id }).select("id, code").single()) as {
    id: string;
    code: string;
  };
}

export async function updateGuest(id: string, g: GuestInput): Promise<void> {
  const rows = unwrap(await db().from("guests").update(g).eq("id", id).select("id")) as { id: string }[];
  if (!rows.length) throw new DbError("Tamu tidak ditemukan atau Anda bukan admin.");
}

/**
 * Hapus tamu; QR-nya tidak berlaku lagi. Tamu yang sudah check-in ditolak database
 * (TAMU_SUDAH_CHECKIN, migrasi 0600, keputusan pemilik): batalkan check-in-nya dulu.
 */
export async function deleteGuest(id: string): Promise<void> {
  const rows = unwrap(await db().from("guests").delete().eq("id", id).select("id")) as { id: string }[];
  if (!rows.length) throw new DbError("Tamu tidak ditemukan atau Anda bukan admin.");
}

/**
 * Impor banyak tamu dalam SATU insert (satu statement = atomik):
 * kalau satu baris ditolak database, tidak ada yang tersimpan.
 */
export async function importGuests(rows: GuestInput[]): Promise<number> {
  if (!rows.length) return 0;
  const event_id = await eventId();
  const saved = unwrap(
    await db()
      .from("guests")
      .insert(rows.map((r) => ({ ...r, event_id })))
      .select("id"),
  ) as { id: string }[];
  return saved.length;
}

export function onGuestsChange(cb: () => void): () => void {
  const ch = db()
    .channel("tamu-guests")
    .on("postgres_changes", { event: "*", schema: "public", table: "guests" }, cb)
    .on("postgres_changes", { event: "*", schema: "public", table: "checkins" }, cb)
    .subscribe();
  return () => {
    void db().removeChannel(ch);
  };
}

export type EventInfo = { id: string; name: string; event_date: string | null; venue: string | null; card_text: string | null };

/** Info acara untuk kartu QR (M3). */
export async function getEvent(): Promise<EventInfo | null> {
  const rows = unwrap(
    await db()
      .from("events")
      .select("id, name, event_date, venue, card_text")
      .order("created_at", { ascending: true })
      .limit(1),
  ) as EventInfo[];
  return rows[0] ?? null;
}
