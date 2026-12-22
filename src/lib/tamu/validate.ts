// Validasi satu tamu (M2). Dipakai bersama oleh form tambah/edit dan impor CSV/tempel.
// Murni, tanpa akses jaringan.

/** Data tamu siap disimpan ke tabel `guests` (kode dibuat database). */
export type GuestInput = {
  name: string;
  pax: number;
  table_count: number;
  table_labels: string[];
  category: string | null;
  phone: string | null;
  note: string | null;
};

/** Nilai mentah dari form atau satu baris impor (semua teks). */
export type GuestFields = {
  nama?: string;
  pax?: string;
  jumlah_meja?: string;
  nomor_meja?: string;
  kategori?: string;
  no_wa?: string;
  keterangan?: string;
};

export type FieldKey = keyof GuestFields;

export type Validation = {
  data: GuestInput | null;
  /** Galat per kolom; ada galat berarti baris tidak boleh disimpan. */
  errors: Partial<Record<FieldKey, string>>;
  /** Peringatan: baris tetap boleh disimpan. */
  warnings: string[];
};

export const KATEGORI_BAKU = ["VIP", "Mitra", "Media", "Umum"] as const;

export const MAX_NAME = 120;
export const MAX_PAX = 500;
export const MAX_TABLES = 50;
export const MAX_NOTE = 300;

const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** Bilangan bulat dari teks. Terima "8", "8.0", "8,0" (hasil Excel); tolak "8,5", "abc". */
export function parseIntStrict(raw: string): number | null {
  const s = raw.trim().replace(/,0+$|\.0+$/, "");
  if (!/^-?\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

/** "a3, A4;b1" → ["A3","A4","B1"] (unik, urutan dipertahankan). */
export function parseTableLabels(raw: string): string[] {
  const out: string[] = [];
  for (const part of raw.split(/[,;]/)) {
    const t = part.replace(/\s+/g, "").toUpperCase();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

const TABLE_RE = /^[A-Z0-9][A-Z0-9.\-/]{0,9}$/;

/** Kategori baku ditulis seragam ("vip" → "VIP"); kategori lain dibiarkan apa adanya. */
export function normalizeCategory(raw: string): string | null {
  const s = clean(raw);
  if (!s) return null;
  const baku = KATEGORI_BAKU.find((k) => k.toLowerCase() === s.toLowerCase());
  return baku ?? s;
}

export type PhoneResult = { value: string | null; error?: string; warning?: string };

/**
 * Nomor WA: buang spasi, titik, tanda hubung, kurung. Boleh diawali "+".
 * Excel sering membuang angka 0 di depan ("81234…") atau menampilkan angka ilmiah ("8,12E+11").
 */
export function normalizePhone(raw: string): PhoneResult {
  const s = raw.trim();
  if (!s) return { value: null };
  if (/e\+?\d+$/i.test(s)) {
    return { value: null, error: "Nomor WA terbaca sebagai angka ilmiah (mis. 8,12E+11). Ubah kolom jadi teks di Excel." };
  }
  const compact = s.replace(/[\s.\-()]/g, "");
  if (!/^\+?\d+$/.test(compact)) return { value: null, error: "Nomor WA hanya boleh angka (boleh diawali +)." };
  const digits = compact.replace(/^\+/, "");
  if (digits.length < 8 || digits.length > 15) return { value: null, error: "Nomor WA harus 8 sampai 15 digit." };
  if (/^8\d{7,12}$/.test(compact)) {
    return { value: "0" + compact, warning: `Nomor WA ${compact} diawali 8, dianggap 0${compact}.` };
  }
  return { value: compact };
}

export function validateGuest(f: GuestFields): Validation {
  const errors: Validation["errors"] = {};
  const warnings: string[] = [];

  const name = clean(f.nama);
  if (!name) errors.nama = "Nama wajib diisi.";
  else if (name.length > MAX_NAME) errors.nama = `Nama maksimal ${MAX_NAME} karakter.`;

  let pax = 0;
  const paxRaw = clean(f.pax);
  if (!paxRaw) errors.pax = "Pax wajib diisi.";
  else {
    const n = parseIntStrict(paxRaw);
    if (n === null) errors.pax = `Pax harus bilangan bulat, bukan "${paxRaw}".`;
    else if (n < 1) errors.pax = "Pax minimal 1.";
    else if (n > MAX_PAX) errors.pax = `Pax maksimal ${MAX_PAX}.`;
    else pax = n;
  }

  let tableCount = 1;
  const tcRaw = clean(f.jumlah_meja);
  if (tcRaw) {
    const n = parseIntStrict(tcRaw);
    if (n === null) errors.jumlah_meja = `Jumlah meja harus bilangan bulat, bukan "${tcRaw}".`;
    else if (n < 0) errors.jumlah_meja = "Jumlah meja tidak boleh negatif.";
    else if (n > MAX_TABLES) errors.jumlah_meja = `Jumlah meja maksimal ${MAX_TABLES}.`;
    else tableCount = n;
  }

  const labels = parseTableLabels(f.nomor_meja ?? "");
  const bad = labels.filter((t) => !TABLE_RE.test(t));
  if (bad.length) errors.nomor_meja = `Nomor meja tidak valid: ${bad.join(", ")} (huruf/angka, maks 10 karakter).`;
  else if (!errors.jumlah_meja && labels.length > tableCount) {
    warnings.push(`Ada ${labels.length} nomor meja, padahal jumlah meja ${tableCount}.`);
  }

  const phone = normalizePhone(f.no_wa ?? "");
  if (phone.error) errors.no_wa = phone.error;
  if (phone.warning) warnings.push(phone.warning);

  const note = clean(f.keterangan);
  if (note.length > MAX_NOTE) errors.keterangan = `Keterangan maksimal ${MAX_NOTE} karakter.`;

  if (Object.keys(errors).length) return { data: null, errors, warnings };
  return {
    data: {
      name,
      pax,
      table_count: tableCount,
      table_labels: labels,
      category: normalizeCategory(f.kategori ?? ""),
      phone: phone.value,
      note: note || null,
    },
    errors,
    warnings,
  };
}

/** Kebalikan dari validateGuest: isi form edit dari baris tamu yang tersimpan. */
export function toFields(g: {
  name: string;
  pax: number;
  table_count: number;
  table_labels: string[] | null;
  category: string | null;
  phone: string | null;
  note: string | null;
}): GuestFields {
  return {
    nama: g.name,
    pax: String(g.pax),
    jumlah_meja: String(g.table_count),
    nomor_meja: (g.table_labels ?? []).join(", "),
    kategori: g.category ?? "",
    no_wa: g.phone ?? "",
    keterangan: g.note ?? "",
  };
}
