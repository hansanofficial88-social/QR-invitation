// Panggilan database untuk /scan. Semua tulis lewat fungsi RPC (check_in, walk_in,
// void_checkin); client tidak pernah insert ke tabel checkins.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import type { GuestLookup } from "./logic";

// Tipe hasil generator (database.types.ts) belum tentu memuat fungsi M4,
// jadi di sini dipakai klien tanpa tipe skema dan hasilnya dipetakan sendiri.
let sb: SupabaseClient | null = null;
function db(): SupabaseClient {
  sb ??= createClient() as unknown as SupabaseClient;
  return sb;
}

export type CheckinRow = {
  id: string;
  guest_id: string;
  pax_in: number;
  is_over_quota: boolean;
  scanned_at: string;
  voided_at: string | null;
};

export type RecentItem = CheckinRow & {
  guests: { name: string; code: string; is_walkin: boolean; table_labels: string[] } | null;
};

export class DbError extends Error {}

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new DbError(res.error.message);
  return res.data as T;
}

export async function lookupCode(code: string): Promise<GuestLookup | null> {
  return unwrap(await db().rpc("lookup_code", { p_code: code })) as GuestLookup | null;
}

export async function checkIn(args: {
  code: string;
  pax: number;
  allowOver: boolean;
  requestId: string;
}): Promise<CheckinRow> {
  return unwrap(
    await db().rpc("check_in", {
      p_code: args.code,
      p_pax: args.pax,
      p_allow_over: args.allowOver,
      p_request_id: args.requestId,
    }),
  ) as CheckinRow;
}

export async function walkIn(args: {
  name: string;
  pax: number;
  tables: string;
  requestId: string;
}): Promise<{ guest: { id: string; name: string; code: string }; checkin: CheckinRow }> {
  return unwrap(
    await db().rpc("walk_in", {
      p_name: args.name,
      p_pax: args.pax,
      p_tables: args.tables || null,
      p_request_id: args.requestId,
    }),
  ) as { guest: { id: string; name: string; code: string }; checkin: CheckinRow };
}

export async function voidCheckin(id: string): Promise<CheckinRow> {
  return unwrap(await db().rpc("void_checkin", { p_checkin_id: id })) as CheckinRow;
}

export async function isAdmin(): Promise<boolean> {
  const res = await db().rpc("is_admin");
  return !res.error && res.data === true;
}

export async function recentCheckins(limit = 8): Promise<RecentItem[]> {
  return unwrap(
    await db()
      .from("checkins")
      .select("id, guest_id, pax_in, is_over_quota, scanned_at, voided_at, guests(name, code, is_walkin, table_labels)")
      .is("voided_at", null)
      .order("scanned_at", { ascending: false })
      .limit(limit),
  ) as unknown as RecentItem[];
}

/** Berlangganan perubahan checkins (HP lain ikut check-in). Kembalikan fungsi berhenti. */
export function onCheckinsChange(cb: () => void): () => void {
  const ch = db()
    .channel("scan-checkins")
    .on("postgres_changes", { event: "*", schema: "public", table: "checkins" }, cb)
    .subscribe((status) => {
      // Status SUBSCRIBED datang sedikit sebelum postgres_changes benar-benar aktif.
      // Muat ulang sekali setelah jeda supaya perubahan di detik pertama tidak terlewat.
      if (status === "SUBSCRIBED") setTimeout(cb, 1500);
    });
  return () => {
    void db().removeChannel(ch);
  };
}
