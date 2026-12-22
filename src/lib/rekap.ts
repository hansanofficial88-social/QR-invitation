// Logika rekap (M5): agregasi murni dari baris view `guest_status`.
// Tidak ada akses jaringan di sini supaya mudah dites.

/** Satu baris dari view `guest_status` (lihat supabase/migrations). */
export type GuestStatusRow = {
  id: string;
  event_id: string;
  code: string;
  name: string;
  pax: number;
  table_count: number;
  table_labels: string[] | null;
  category: string | null;
  phone: string | null;
  note: string | null;
  is_walkin: boolean;
  created_at: string;
  pax_in: number;
  pax_left: number;
  first_in_at: string | null;
};

export type GuestState = "belum" | "sebagian" | "hadir" | "lebih" | "walkin";

export const STATUS_LABEL: Record<GuestState, string> = {
  belum: "Belum datang",
  sebagian: "Sebagian",
  hadir: "Hadir",
  lebih: "Lebih dari jatah",
  walkin: "Walk-in",
};

export const NO_CATEGORY = "Tanpa kategori";
export const NO_TABLE = "Belum ada meja";
export const WALKIN_CATEGORY = "Walk-in";

// Angka dari PostgREST bisa datang sebagai string (bigint/numeric); paksa jadi number.
const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function guestState(g: Pick<GuestStatusRow, "is_walkin" | "pax" | "pax_in">): GuestState {
  if (g.is_walkin) return "walkin";
  const paxIn = num(g.pax_in);
  const pax = num(g.pax);
  if (paxIn <= 0) return "belum";
  if (paxIn < pax) return "sebagian";
  if (paxIn === pax) return "hadir";
  return "lebih";
}

export const tableLabels = (g: Pick<GuestStatusRow, "table_labels">): string[] =>
  (g.table_labels ?? []).map((t) => t.trim()).filter(Boolean);

export type Totals = {
  reservasi: { total: number; checkedIn: number };
  pax: { invited: number; present: number; overQuota: number };
  meja: { booked: number; filled: number };
  walkin: { count: number; pax: number };
  /** Semua orang yang sudah masuk, termasuk walk-in. */
  peopleInside: number;
};

/**
 * Angka ringkasan sesuai PRD 5:
 * - reservasi & pax & meja hanya menghitung undangan (bukan walk-in)
 * - meja terisi = jumlah meja dari reservasi yang sudah check-in (minimal 1 orang)
 * - walk-in dihitung terpisah
 */
export function computeTotals(rows: GuestStatusRow[]): Totals {
  const t: Totals = {
    reservasi: { total: 0, checkedIn: 0 },
    pax: { invited: 0, present: 0, overQuota: 0 },
    meja: { booked: 0, filled: 0 },
    walkin: { count: 0, pax: 0 },
    peopleInside: 0,
  };
  for (const g of rows) {
    const paxIn = num(g.pax_in);
    t.peopleInside += paxIn;
    if (g.is_walkin) {
      t.walkin.count += 1;
      t.walkin.pax += paxIn;
      continue;
    }
    const pax = num(g.pax);
    const tables = num(g.table_count);
    t.reservasi.total += 1;
    t.pax.invited += pax;
    t.pax.present += paxIn;
    t.pax.overQuota += Math.max(paxIn - pax, 0);
    t.meja.booked += tables;
    if (paxIn > 0) {
      t.reservasi.checkedIn += 1;
      t.meja.filled += tables;
    }
  }
  return t;
}

export type GroupSummary = {
  key: string;
  reservasi: number;
  checkedIn: number;
  paxInvited: number;
  paxPresent: number;
};

const sortGroups = (groups: Map<string, GroupSummary>, last: string[]) =>
  [...groups.values()].sort((a, b) => {
    const la = last.indexOf(a.key);
    const lb = last.indexOf(b.key);
    if (la !== lb) return la - lb; // grup khusus selalu di akhir
    return a.key.localeCompare(b.key, "id", { numeric: true, sensitivity: "base" });
  });

/** Ringkasan per kategori. Walk-in dijadikan grup sendiri. */
export function summarizeByCategory(rows: GuestStatusRow[]): GroupSummary[] {
  const groups = new Map<string, GroupSummary>();
  for (const g of rows) {
    const key = g.is_walkin ? WALKIN_CATEGORY : g.category?.trim() || NO_CATEGORY;
    const s = groups.get(key) ?? { key, reservasi: 0, checkedIn: 0, paxInvited: 0, paxPresent: 0 };
    const paxIn = num(g.pax_in);
    s.reservasi += 1;
    if (paxIn > 0) s.checkedIn += 1;
    if (!g.is_walkin) s.paxInvited += num(g.pax);
    s.paxPresent += paxIn;
    groups.set(key, s);
  }
  // indexOf -1 untuk grup biasa → urutan: biasa (A-Z), Tanpa kategori, Walk-in
  return sortGroups(groups, [NO_CATEGORY, WALKIN_CATEGORY]);
}

export type TableSummary = GroupSummary & { guests: string[]; filled: boolean };

/**
 * Ringkasan per nomor meja. Reservasi dengan beberapa meja (A3, A4) muncul di
 * setiap mejanya; pax tidak dibagi per meja, jadi kolom pax di sini adalah
 * pax reservasi yang memakai meja itu (bisa terhitung di lebih dari satu meja).
 */
export function summarizeByTable(rows: GuestStatusRow[]): TableSummary[] {
  const groups = new Map<string, TableSummary>();
  for (const g of rows) {
    const labels = tableLabels(g);
    const keys = labels.length ? labels : g.is_walkin ? [] : [NO_TABLE];
    const paxIn = num(g.pax_in);
    for (const key of keys) {
      const s =
        groups.get(key) ??
        { key, reservasi: 0, checkedIn: 0, paxInvited: 0, paxPresent: 0, guests: [], filled: false };
      s.reservasi += 1;
      if (paxIn > 0) {
        s.checkedIn += 1;
        s.filled = true;
      }
      if (!g.is_walkin) s.paxInvited += num(g.pax);
      s.paxPresent += paxIn;
      s.guests.push(g.name);
      groups.set(key, s);
    }
  }
  return [...groups.values()].sort((a, b) => {
    if ((a.key === NO_TABLE) !== (b.key === NO_TABLE)) return a.key === NO_TABLE ? 1 : -1;
    return a.key.localeCompare(b.key, "id", { numeric: true, sensitivity: "base" });
  });
}

export type RekapFilter = {
  q?: string;
  status?: GuestState | "semua" | "datang"; // "datang" = sudah check-in (sebagian/hadir/lebih/walk-in)
  category?: string | "semua";
  table?: string | "semua";
};

const norm = (s: string) => s.toLocaleLowerCase("id").normalize("NFKD").replace(/\p{M}/gu, "");

export function filterRows(rows: GuestStatusRow[], f: RekapFilter): GuestStatusRow[] {
  const q = norm(f.q?.trim() ?? "");
  return rows.filter((g) => {
    const state = guestState(g);
    if (f.status && f.status !== "semua") {
      if (f.status === "datang") {
        if (state === "belum") return false;
      } else if (state !== f.status) return false;
    }
    if (f.category && f.category !== "semua") {
      const cat = g.is_walkin ? WALKIN_CATEGORY : g.category?.trim() || NO_CATEGORY;
      if (cat !== f.category) return false;
    }
    if (f.table && f.table !== "semua") {
      const labels = tableLabels(g);
      if (f.table === NO_TABLE ? labels.length > 0 : !labels.includes(f.table)) return false;
    }
    if (q) {
      const hay = norm([g.name, g.code, g.category ?? "", tableLabels(g).join(" "), g.note ?? ""].join(" "));
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export type SortKey = "name" | "code" | "category" | "table" | "pax" | "pax_in" | "first_in_at" | "status";

const STATE_ORDER: Record<GuestState, number> = { lebih: 0, hadir: 1, sebagian: 2, walkin: 3, belum: 4 };

export function sortRows(rows: GuestStatusRow[], key: SortKey, dir: "asc" | "desc" = "asc"): GuestStatusRow[] {
  const cmpStr = (a: string, b: string) => a.localeCompare(b, "id", { numeric: true, sensitivity: "base" });
  const val = (g: GuestStatusRow): string | number => {
    switch (key) {
      case "name": return g.name;
      case "code": return g.code;
      case "category": return g.category ?? "";
      case "table": return tableLabels(g)[0] ?? "\uffff";
      case "pax": return num(g.pax);
      case "pax_in": return num(g.pax_in);
      case "first_in_at": return g.first_in_at ? Date.parse(g.first_in_at) : Number.POSITIVE_INFINITY;
      case "status": return STATE_ORDER[guestState(g)];
    }
  };
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = val(a);
    const vb = val(b);
    const c = typeof va === "number" && typeof vb === "number" ? va - vb : cmpStr(String(va), String(vb));
    return c !== 0 ? sign * c : cmpStr(a.name, b.name);
  });
}

/** Opsi dropdown filter dari data yang ada. */
export function filterOptions(rows: GuestStatusRow[]) {
  const cats = new Set<string>();
  const tables = new Set<string>();
  let hasNoTable = false;
  for (const g of rows) {
    cats.add(g.is_walkin ? WALKIN_CATEGORY : g.category?.trim() || NO_CATEGORY);
    const labels = tableLabels(g);
    labels.forEach((t) => tables.add(t));
    if (!labels.length && !g.is_walkin) hasNoTable = true;
  }
  const cmp = (a: string, b: string) => a.localeCompare(b, "id", { numeric: true, sensitivity: "base" });
  return {
    categories: [...cats].sort(cmp),
    tables: [...[...tables].sort(cmp), ...(hasNoTable ? [NO_TABLE] : [])],
  };
}

const JAKARTA = "Asia/Jakarta";

/** "2026-12-31 18:42" dalam WIB, format yang dikenali Excel sebagai tanggal. */
export function formatDateTimeWIB(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: JAKARTA,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hour12: false,
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  const hour = p.hour === "24" ? "00" : p.hour;
  return `${p.year}-${p.month}-${p.day} ${hour}:${p.minute}`;
}

/** "18.42" untuk tampilan di tabel. */
export function formatTimeWIB(iso: string | null): string {
  const s = formatDateTimeWIB(iso);
  return s ? s.slice(11).replace(":", ".") : "";
}
