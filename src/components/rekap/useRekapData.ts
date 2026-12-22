"use client";
// Data rekap realtime (M5).
// Strategi sederhana dan tahan banting: setiap perubahan di tabel guests/checkins
// (lewat Supabase Realtime) memicu ambil ulang view guest_status. Ambil ulang
// di-debounce supaya rentetan scan tidak membanjiri server, tapi tetap jauh di
// bawah target 3 detik. Kalau kanal realtime putus, ada polling cadangan.
import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import type { GuestStatusRow } from "@/lib/rekap";

const DEBOUNCE_MS = 300;
const FALLBACK_POLL_MS = 10_000; // hanya saat realtime tidak tersambung
const PAGE = 1000; // sama dengan api.max_rows di supabase/config

export type EventInfo = {
  id: string;
  name: string;
  event_date: string | null;
  venue: string | null;
  card_text: string | null;
};

export type LiveState = "connecting" | "live" | "offline";

async function fetchAllGuestStatus(sb: SupabaseClient): Promise<GuestStatusRow[]> {
  const rows: GuestStatusRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb
      .from("guest_status")
      .select("*")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as GuestStatusRow[]));
    if (!data || data.length < PAGE) return rows;
  }
}

export function useRekapData() {
  const [rows, setRows] = useState<GuestStatusRow[] | null>(null);
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<LiveState>("connecting");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const sbRef = useRef<SupabaseClient | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(false);
  const again = useRef(false);

  const load = useCallback(async () => {
    const sb = (sbRef.current ??= createClient() as unknown as SupabaseClient);
    // Jangan jalankan dua fetch bersamaan; kalau ada perubahan saat fetch, ulangi sekali.
    if (inFlight.current) {
      again.current = true;
      return;
    }
    inFlight.current = true;
    try {
      do {
        again.current = false;
        const [list, ev] = await Promise.all([
          fetchAllGuestStatus(sb),
          sb.from("events").select("id,name,event_date,venue,card_text").order("created_at").limit(1).maybeSingle(),
        ]);
        setRows(list);
        if (!ev.error) setEvent((ev.data as EventInfo | null) ?? null);
        setError(null);
        setUpdatedAt(new Date());
      } while (again.current);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      inFlight.current = false;
    }
  }, []);

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), DEBOUNCE_MS);
  }, [load]);

  useEffect(() => {
    const sb = (sbRef.current ??= createClient() as unknown as SupabaseClient);
    // Muat awal lewat callback (bukan langsung di badan effect).
    const first = setTimeout(() => void load(), 0);

    const channel = sb
      .channel("rekap-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "checkins" }, schedule)
      .on("postgres_changes", { event: "*", schema: "public", table: "guests" }, schedule)
      // SUBSCRIBED datang sebelum postgres_changes siap; perubahan di celah itu
      // tidak dikirim. Ambil ulang lagi saat server bilang langganan DB aktif.
      .on("system", {}, (msg: { extension?: string; status?: string }) => {
        if (msg?.extension === "postgres_changes" && msg.status === "ok") schedule();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setLive("live");
          schedule(); // tutup celah perubahan selama menyambung ulang
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setLive("offline");
        }
      });

    const poll = setInterval(() => {
      if (channel.state !== "joined") void load();
    }, FALLBACK_POLL_MS);

    // HP yang layarnya mati lalu dinyalakan lagi: segarkan langsung.
    const onVisible = () => document.visibilityState === "visible" && schedule();
    const onOnline = () => schedule();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);

    return () => {
      clearTimeout(first);
      clearInterval(poll);
      if (timer.current) clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      void sb.removeChannel(channel);
    };
  }, [load, schedule]);

  return { rows, event, error, live, updatedAt, reload: load };
}
