// Ekspor CSV rekap (M5). UTF-8 dengan BOM supaya Excel membaca huruf non-ASCII dengan benar.
import { formatDateTimeWIB, guestState, STATUS_LABEL, tableLabels, type GuestStatusRow } from "./rekap";

export const BOM = "\uFEFF";

/**
 * Pemisah kolom. Excel dengan regional Indonesia memakai ";" sebagai list separator,
 * jadi file ber-koma akan terbuka dalam satu kolom. Bawaan ";" untuk Excel Indonesia,
 * "," untuk Excel/Sheets berbahasa Inggris.
 */
export type Delimiter = ";" | ",";

/**
 * Kode undangan seperti "234E56" atau "2E3456" dibaca Excel sebagai angka ilmiah,
 * dan "234567" kehilangan format teks. Bungkus jadi rumus teks ="..." supaya tetap utuh.
 */
const looksNumeric = (s: string) => /^\d+(E\d+)?$/i.test(s);

/** Cegah CSV/formula injection: sel yang diawali = + - @ tab atau CR diberi awalan '. */
const FORMULA_START = /^[=+\-@\t\r]/;

export function escapeCell(value: unknown, delimiter: Delimiter, opts: { keepText?: boolean } = {}): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let s = String(value);
  if (opts.keepText && looksNumeric(s)) return `="${s}"`;
  if (FORMULA_START.test(s)) s = `'${s}`;
  const needsQuote = s.includes(delimiter) || /["\r\n]/.test(s) || s !== s.trim();
  return needsQuote ? `"${s.replace(/"/g, '""')}"` : s;
}

export type Column<T> = { header: string; value: (row: T) => unknown; keepText?: boolean };

export function toCsv<T>(rows: T[], columns: Column<T>[], delimiter: Delimiter = ";"): string {
  const lines = [
    columns.map((c) => escapeCell(c.header, delimiter)).join(delimiter),
    ...rows.map((r) => columns.map((c) => escapeCell(c.value(r), delimiter, { keepText: c.keepText })).join(delimiter)),
  ];
  // CRLF: baris baru standar RFC 4180, aman untuk Excel di Windows.
  return BOM + lines.join("\r\n") + "\r\n";
}

export const REKAP_COLUMNS: Column<GuestStatusRow>[] = [
  { header: "Nama", value: (g) => g.name },
  { header: "Kode", value: (g) => g.code, keepText: true },
  { header: "Kategori", value: (g) => (g.is_walkin ? "Walk-in" : g.category ?? "") },
  { header: "Meja", value: (g) => tableLabels(g).join(", ") },
  { header: "Jumlah meja", value: (g) => Number(g.table_count) },
  { header: "Pax undangan", value: (g) => (g.is_walkin ? "" : Number(g.pax)) },
  { header: "Pax hadir", value: (g) => Number(g.pax_in) },
  { header: "Lebih dari jatah", value: (g) => (g.is_walkin ? "" : Math.max(Number(g.pax_in) - Number(g.pax), 0)) },
  { header: "Jam masuk pertama (WIB)", value: (g) => formatDateTimeWIB(g.first_in_at) },
  { header: "Status", value: (g) => STATUS_LABEL[guestState(g)] },
  { header: "Keterangan", value: (g) => g.note ?? "" },
];

export function rekapCsv(rows: GuestStatusRow[], delimiter: Delimiter = ";"): string {
  return toCsv(rows, REKAP_COLUMNS, delimiter);
}

/** Nama file aman: rekap-<nama-acara>-<YYYYMMDD-HHmm>.csv */
export function rekapFilename(eventName: string | null | undefined, now = new Date()): string {
  const slug =
    (eventName ?? "")
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "acara";
  const stamp = formatDateTimeWIB(now.toISOString()).replace(/[-:]/g, "").replace(" ", "-");
  return `rekap-${slug}-${stamp}.csv`;
}

/** Unduh di browser. Dipisah dari toCsv supaya logika bisa dites tanpa DOM. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
