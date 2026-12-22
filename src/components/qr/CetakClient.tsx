"use client";
// Lembar cetak kartu QR (M3): A4 tegak, 3 × 4 = 12 kartu (52,5 × 70 mm) per halaman,
// dengan garis potong putus-putus. Kartu memakai renderer yang sama dengan unduhan PNG.
import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import { createClient } from "@/lib/supabase/client";
import { renderCardPng } from "@/lib/qr/browser";
import type { CardEvent, CardGuest } from "@/lib/qr/format";
import { CARDS_PER_PAGE, PRINT_CSS, SELECTION_KEY, chunk, paginate, parseIds, previewScale, SHEET } from "@/lib/qr/sheet";
import { getEvent } from "@/lib/tamu/api";

type Row = CardGuest & { id: string };
type Card = Row & { src: string };

const COLS = "code, id, name, pax, table_count, table_labels, phone";

async function loadGuests(ids: string[] | null): Promise<Row[]> {
  const db = createClient();
  let rows: Row[] = [];
  if (ids) {
    for (const part of chunk(ids, 100)) {
      const { data, error } = await db.from("guests").select(COLS).in("id", part);
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as Row[]));
    }
  } else {
    const { data, error } = await db
      .from("guests")
      .select(COLS)
      .eq("is_walkin", false)
      .order("name", { ascending: true })
      .limit(5000);
    if (error) throw new Error(error.message);
    rows = (data ?? []) as Row[];
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "id"));
}

/** ?ids=a,b,c, atau ?sel=1 untuk pilihan besar yang disimpan /tamu di sessionStorage. */
function selectedIds(): string[] | null {
  const q = new URLSearchParams(window.location.search);
  if (q.get("sel")) return parseIds(sessionStorage.getItem(SELECTION_KEY));
  return q.has("ids") ? parseIds(q.get("ids")) : null;
}

export default function CetakClient() {
  const [event, setEvent] = useState<CardEvent | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [filtered, setFiltered] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState(1);

  // Pratinjau A4 menyesuaikan lebar layar HP (hanya di layar, bukan saat cetak).
  useEffect(() => {
    const fit = () => setScale(previewScale(document.documentElement.clientWidth));
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    (async () => {
      try {
        const ids = selectedIds();
        setFiltered(ids !== null);
        const [ev, guests] = await Promise.all([getEvent(), loadGuests(ids)]);
        const e: CardEvent = ev ?? { name: null };
        if (cancelled) return;
        setEvent(e);
        setTotal(guests.length);
        // Render satu per satu supaya halaman tetap responsif; tampilkan bertahap.
        const done: Card[] = [];
        for (const g of guests) {
          const blob = await renderCardPng(g, e, SHEET.cardPx);
          if (cancelled) return;
          const src = URL.createObjectURL(blob);
          urls.push(src);
          done.push({ ...g, src });
          if (done.length % CARDS_PER_PAGE === 0 || done.length === guests.length) setCards([...done]);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Gagal memuat data tamu.");
      }
    })();
    return () => {
      cancelled = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const ready = total !== null && cards.length === total;
  const pages = paginate(cards);

  return (
    <div className="cetak-root">
      <style>{PRINT_CSS}</style>

      <div className="mx-auto max-w-3xl space-y-3 p-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">Cetak kartu QR</h1>
          <Link href="/tamu" className="inline-flex min-h-11 items-center underline">
            Kembali ke daftar tamu
          </Link>
        </div>
        {error ? (
          <p role="alert" className="rounded-lg bg-red-100 p-3 text-red-900">
            {error}
          </p>
        ) : total === null ? (
          <p>Memuat data tamu…</p>
        ) : total === 0 ? (
          <p>
            {filtered ? "Tidak ada tamu terpilih." : "Belum ada tamu undangan."}{" "}
            <Link href="/tamu" className="inline-flex min-h-11 items-center underline">
              Tambah atau impor tamu
            </Link>
            .
          </p>
        ) : (
          <>
            <p aria-live="polite">
              {filtered ? "Tamu terpilih" : "Semua tamu undangan"}: <b>{total}</b> kartu, {Math.ceil(total / CARDS_PER_PAGE)}{" "}
              halaman A4 ({CARDS_PER_PAGE} kartu per halaman).
              {!ready && ` Menyiapkan ${cards.length}/${total}…`}
              {event && <> Acara: <b>{event.name || "Grand Opening"}</b>.</>}
            </p>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!ready}
              className="min-h-11 rounded-lg bg-foreground px-5 font-semibold text-background disabled:opacity-50"
            >
              {ready ? "Cetak" : "Menyiapkan kartu…"}
            </button>
            <p className="text-sm text-muted">
              Saat mencetak, pilih kertas <b>A4</b>, skala <b>100% / Ukuran sebenarnya</b> (jangan &quot;Sesuaikan
              halaman&quot;), dan matikan header/footer. Gunting mengikuti garis putus-putus; tiap kartu 5,25 × 7 cm.
            </p>
          </>
        )}
      </div>

      <div className="cetak-pages" style={{ "--pratinjau": scale } as CSSProperties}>
        {pages.map((page, i) => (
          <section key={i} className="cetak-sheet" aria-label={`Halaman ${i + 1}`}>
            <div className="cetak-grid">
              {page.map((c) => (
                // eslint-disable-next-line @next/next/no-img-element -- blob URL hasil canvas
                <img key={c.id} src={c.src} alt={`Kartu QR ${c.name}, kode ${c.code}`} className="cetak-card" />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

