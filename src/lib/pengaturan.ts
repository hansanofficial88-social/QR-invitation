// Validasi form pengaturan acara (M5). Murni, tanpa akses database.

export const LIMITS = { name: 120, venue: 200, card_text: 280 } as const;

export type EventSettings = {
  name: string;
  event_date: string | null; // YYYY-MM-DD
  venue: string | null;
  card_text: string | null;
};

export type SettingsErrors = Partial<Record<keyof EventSettings, string>>;

const clean = (v: FormDataEntryValue | null | undefined) =>
  typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "";

function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function parseSettings(
  form: Pick<FormData, "get">,
): { ok: true; value: EventSettings } | { ok: false; errors: SettingsErrors } {
  const name = clean(form.get("name")).replace(/\s+/g, " ");
  const event_date = clean(form.get("event_date"));
  const venue = clean(form.get("venue")).replace(/\s+/g, " ");
  const card_text = clean(form.get("card_text"));
  const errors: SettingsErrors = {};

  if (!name) errors.name = "Nama acara wajib diisi.";
  else if (name.length > LIMITS.name) errors.name = `Maksimal ${LIMITS.name} karakter.`;
  if (event_date && !isValidDate(event_date)) errors.event_date = "Tanggal tidak valid.";
  if (venue.length > LIMITS.venue) errors.venue = `Maksimal ${LIMITS.venue} karakter.`;
  if (card_text.length > LIMITS.card_text) errors.card_text = `Maksimal ${LIMITS.card_text} karakter.`;

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { name, event_date: event_date || null, venue: venue || null, card_text: card_text || null },
  };
}

/** "Kamis, 31 Desember 2026" */
export function formatEventDate(iso: string | null): string {
  if (!iso || !isValidDate(iso)) return "";
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
}
