// Teks bersama untuk kartu QR dan pesan WA (M3).

export type CardGuest = {
  code: string;
  name: string;
  pax: number;
  table_count: number;
  table_labels: string[] | null;
  phone?: string | null;
};

export type CardEvent = {
  name: string | null;
  event_date?: string | null; // YYYY-MM-DD
  venue?: string | null;
  card_text?: string | null;
};

export const DEFAULT_EVENT_NAME = "Grand Opening";
export const DEFAULT_CARD_TEXT = "Tunjukkan QR ini kepada panitia di pintu masuk.";

export function eventName(ev: CardEvent): string {
  return ev.name?.trim() || DEFAULT_EVENT_NAME;
}

export function cardInstruction(ev: CardEvent): string {
  return ev.card_text?.trim() || DEFAULT_CARD_TEXT;
}

/** "8 PAX · Meja A3, A4". Tanpa nomor meja: "8 PAX · 2 meja" (atau "8 PAX" bila 0 meja). */
export function paxTableLine(g: Pick<CardGuest, "pax" | "table_count" | "table_labels">): string {
  const labels = (g.table_labels ?? []).map((s) => s.trim()).filter(Boolean);
  const pax = `${g.pax} PAX`;
  if (labels.length) return `${pax} · Meja ${labels.join(", ")}`;
  if (g.table_count > 0) return `${pax} · ${g.table_count} meja`;
  return pax;
}

/** Tanggal acara dalam bahasa Indonesia, mis. "Sabtu, 10 Januari 2027". */
export function formatEventDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}

/** Baris kecil di bawah nama acara: "Sabtu, 10 Januari 2027 · Hotel X". */
export function eventSubline(ev: CardEvent): string {
  return [formatEventDate(ev.event_date), ev.venue?.trim()].filter(Boolean).join(" · ");
}

/** Nama file PNG kartu: kartu-K7P2QX-pt-sinar-jaya.png */
export function cardFileName(g: Pick<CardGuest, "code" | "name">): string {
  const slug = g.name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `kartu-${g.code}${slug ? "-" + slug : ""}.png`;
}
