// Impor tamu (M2): baca CSV atau teks tempelan dari Excel/Google Sheets,
// lalu validasi tiap baris untuk pratinjau. Format sesuai data/tamu-template.csv.

import { validateGuest, type FieldKey, type GuestFields, type GuestInput } from "./validate";

export const TEMPLATE_COLUMNS: FieldKey[] = [
  "nama",
  "pax",
  "jumlah_meja",
  "nomor_meja",
  "kategori",
  "no_wa",
  "keterangan",
];

export const MAX_IMPORT_ROWS = 2000;

// Nama kolom alternatif yang sering dipakai orang.
const HEADER_ALIASES: Record<string, FieldKey> = {
  nama: "nama",
  nama_tamu: "nama",
  nama_tamu_rombongan: "nama",
  nama_rombongan: "nama",
  pax: "pax",
  jumlah_pax: "pax",
  jumlah_orang: "pax",
  jumlah_meja: "jumlah_meja",
  jml_meja: "jumlah_meja",
  nomor_meja: "nomor_meja",
  no_meja: "nomor_meja",
  meja: "nomor_meja",
  kategori: "kategori",
  no_wa: "no_wa",
  nomor_wa: "no_wa",
  wa: "no_wa",
  whatsapp: "no_wa",
  no_hp: "no_wa",
  kontak: "no_wa",
  no_wa_kontak: "no_wa",
  keterangan: "keterangan",
  catatan: "keterangan",
};

export type Delimiter = "\t" | ";" | ",";

export type ImportRow = {
  /** Nomor baris di file/tempelan (1 = baris pertama). */
  line: number;
  fields: GuestFields;
  data: GuestInput | null;
  errors: Partial<Record<FieldKey, string>>;
  warnings: string[];
};

export type ImportResult = {
  delimiter: Delimiter;
  hasHeader: boolean;
  /** Kolom yang tidak dikenali (diabaikan). */
  ignoredColumns: string[];
  rows: ImportRow[];
  /** Galat tingkat file, mis. kolom wajib tidak ada. Bila ada, rows kosong. */
  fileError?: string;
};

const normHeader = (h: string) =>
  h
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

/** Tebak pemisah dari baris pertama: tab (tempelan Excel/Sheets), ";" (Excel Indonesia), atau ",". */
export function detectDelimiter(text: string): Delimiter {
  const first = text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "";
  if (first.includes("\t")) return "\t";
  let inQ = false;
  let semi = 0;
  let comma = 0;
  for (const ch of first) {
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch === ";") semi++;
    else if (!inQ && ch === ",") comma++;
  }
  return semi > comma ? ";" : ",";
}

/** Parser CSV sederhana (RFC 4180): tanda kutip, "" di dalam kutip, baris baru di dalam kutip, CRLF. */
export function parseDelimited(text: string, delim: Delimiter): string[][] {
  const s = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQ = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inQ) {
      if (ch === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else inQ = false;
      } else cell += ch;
    } else if (ch === '"' && cell.trim() === "") {
      cell = "";
      inQ = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const isBlank = (r: string[]) => r.every((c) => c.trim() === "");

/**
 * Baca teks CSV/tempelan menjadi baris tamu yang sudah divalidasi.
 * Baris header opsional: kalau baris pertama tidak memuat kolom "nama", kolom dianggap
 * berurutan seperti template (nama, pax, jumlah_meja, nomor_meja, kategori, no_wa, keterangan).
 * `existingNames` (huruf kecil) dipakai untuk memperingatkan nama yang sudah ada di daftar.
 */
export function parseGuestImport(text: string, existingNames: Iterable<string> = []): ImportResult {
  const delimiter = detectDelimiter(text);
  const table = parseDelimited(text, delimiter);
  const firstIdx = table.findIndex((r) => !isBlank(r));
  const base: ImportResult = { delimiter, hasHeader: false, ignoredColumns: [], rows: [] };
  if (firstIdx < 0) return { ...base, fileError: "Data kosong." };

  const headerCells = table[firstIdx].map(normHeader);
  const mapped = headerCells.map((h) => HEADER_ALIASES[h]);
  const hasHeader = mapped.includes("nama");

  let columns: (FieldKey | undefined)[];
  const ignoredColumns: string[] = [];
  if (hasHeader) {
    columns = mapped.map((k, i) => {
      if (!k && table[firstIdx][i].trim()) ignoredColumns.push(table[firstIdx][i].trim());
      return k;
    });
    if (!columns.includes("pax")) {
      return { ...base, hasHeader, fileError: 'Kolom "pax" tidak ditemukan. Pakai header seperti data/tamu-template.csv.' };
    }
  } else {
    columns = TEMPLATE_COLUMNS;
  }

  const dataRows: { line: number; cells: string[] }[] = [];
  for (let i = hasHeader ? firstIdx + 1 : firstIdx; i < table.length; i++) {
    if (!isBlank(table[i])) dataRows.push({ line: i + 1, cells: table[i] });
  }
  if (!dataRows.length) return { ...base, hasHeader, ignoredColumns, fileError: "Tidak ada baris tamu di bawah header." };
  if (dataRows.length > MAX_IMPORT_ROWS) {
    return { ...base, hasHeader, ignoredColumns, fileError: `Maksimal ${MAX_IMPORT_ROWS} baris sekali impor (ada ${dataRows.length}).` };
  }

  const existing = new Set([...existingNames].map((n) => n.trim().toLowerCase()));
  const seen = new Map<string, number>();

  const rows = dataRows.map(({ line, cells }): ImportRow => {
    const fields: GuestFields = {};
    columns.forEach((k, i) => {
      if (k && cells[i] !== undefined && fields[k] === undefined) fields[k] = cells[i];
    });
    const v = validateGuest(fields);
    const warnings = [...v.warnings];
    if (!hasHeader && cells.length > TEMPLATE_COLUMNS.length && cells.slice(TEMPLATE_COLUMNS.length).some((c) => c.trim())) {
      warnings.push(`Ada ${cells.length - TEMPLATE_COLUMNS.length} kolom lebih; diabaikan.`);
    }
    if (v.data) {
      const key = v.data.name.toLowerCase();
      if (existing.has(key)) warnings.push("Nama ini sudah ada di daftar tamu.");
      const prev = seen.get(key);
      if (prev !== undefined) warnings.push(`Nama sama dengan baris ${prev}.`);
      else seen.set(key, line);
    }
    return { line, fields, data: v.data, errors: v.errors, warnings };
  });

  return { delimiter, hasHeader, ignoredColumns, rows };
}

export function summarizeImport(rows: ImportRow[]) {
  const valid = rows.filter((r) => r.data);
  return {
    total: rows.length,
    valid: valid.length,
    invalid: rows.length - valid.length,
    warned: rows.filter((r) => r.warnings.length).length,
    pax: valid.reduce((s, r) => s + (r.data?.pax ?? 0), 0),
  };
}
