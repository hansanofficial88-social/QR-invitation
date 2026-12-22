import { describe, expect, it } from "vitest";
import {
  computeTotals,
  filterOptions,
  filterRows,
  formatDateTimeWIB,
  formatTimeWIB,
  guestState,
  NO_CATEGORY,
  NO_TABLE,
  sortRows,
  summarizeByCategory,
  summarizeByTable,
  type GuestStatusRow,
} from "./rekap";

// DATA CONTOH untuk pengujian, bukan daftar tamu asli.
let seq = 0;
function row(p: Partial<GuestStatusRow>): GuestStatusRow {
  seq += 1;
  const pax = p.pax ?? 1;
  const paxIn = p.pax_in ?? 0;
  return {
    id: `id-${seq}`,
    event_id: "ev-1",
    code: `CODE${seq}`,
    name: `Tamu Contoh ${seq}`,
    pax,
    table_count: 1,
    table_labels: [],
    category: null,
    phone: null,
    note: null,
    is_walkin: false,
    created_at: "2026-12-31T10:00:00Z",
    first_in_at: paxIn > 0 ? "2026-12-31T11:42:00Z" : null,
    ...p,
    pax_in: paxIn,
    pax_left: Math.max(pax - paxIn, 0),
  };
}

const SAMPLE: GuestStatusRow[] = [
  row({ name: "PT Sinar Jaya (contoh)", pax: 8, pax_in: 4, table_count: 2, table_labels: ["A3", "A4"], category: "Mitra" }),
  row({ name: "Budi (contoh)", pax: 2, pax_in: 2, table_labels: ["A10"], category: "VIP" }),
  row({ name: "Citra (contoh)", pax: 3, pax_in: 0, table_labels: ["A3"], category: "VIP" }),
  row({ name: "Dewi (contoh)", pax: 2, pax_in: 3, table_labels: ["B1"], category: "Media" }),
  row({ name: "Eko (contoh)", pax: 1, pax_in: 0, table_count: 0, category: null }),
  row({ name: "Walk-in Fajar (contoh)", pax: 2, pax_in: 2, is_walkin: true, table_count: 0 }),
];

describe("guestState", () => {
  it("membedakan belum, sebagian, hadir, lebih, walk-in", () => {
    expect(SAMPLE.map(guestState)).toEqual(["sebagian", "hadir", "belum", "lebih", "belum", "walkin"]);
  });
  it("menerima angka dalam bentuk string dari PostgREST", () => {
    expect(guestState({ is_walkin: false, pax: "4" as unknown as number, pax_in: "4" as unknown as number })).toBe("hadir");
  });
});

describe("computeTotals", () => {
  const t = computeTotals(SAMPLE);
  it("reservasi tidak termasuk walk-in", () => {
    expect(t.reservasi).toEqual({ total: 5, checkedIn: 3 });
  });
  it("pax hadir vs diundang, plus kelebihan", () => {
    expect(t.pax).toEqual({ invited: 16, present: 9, overQuota: 1 });
  });
  it("meja terisi = meja dari reservasi yang sudah check-in", () => {
    expect(t.meja).toEqual({ booked: 5, filled: 4 });
  });
  it("walk-in dihitung terpisah, orang di dalam mencakup semuanya", () => {
    expect(t.walkin).toEqual({ count: 1, pax: 2 });
    expect(t.peopleInside).toBe(11);
  });
  it("data kosong menghasilkan nol semua", () => {
    expect(computeTotals([])).toEqual({
      reservasi: { total: 0, checkedIn: 0 },
      pax: { invited: 0, present: 0, overQuota: 0 },
      meja: { booked: 0, filled: 0 },
      walkin: { count: 0, pax: 0 },
      peopleInside: 0,
    });
  });
});

describe("summarizeByCategory", () => {
  it("mengelompokkan dan menaruh Tanpa kategori lalu Walk-in di akhir", () => {
    const s = summarizeByCategory(SAMPLE);
    expect(s.map((x) => x.key)).toEqual(["Media", "Mitra", "VIP", NO_CATEGORY, "Walk-in"]);
    expect(s.find((x) => x.key === "VIP")).toMatchObject({ reservasi: 2, checkedIn: 1, paxInvited: 5, paxPresent: 2 });
    expect(s.find((x) => x.key === "Walk-in")).toMatchObject({ reservasi: 1, paxInvited: 0, paxPresent: 2 });
  });
});

describe("summarizeByTable", () => {
  const s = summarizeByTable(SAMPLE);
  it("urut natural (A3 sebelum A10), Belum ada meja di akhir, walk-in tanpa meja tidak muncul", () => {
    expect(s.map((x) => x.key)).toEqual(["A3", "A4", "A10", "B1", NO_TABLE]);
  });
  it("meja berbagi reservasi dihitung per meja", () => {
    const a3 = s.find((x) => x.key === "A3")!;
    expect(a3).toMatchObject({ reservasi: 2, checkedIn: 1, paxInvited: 11, paxPresent: 4, filled: true });
    expect(a3.guests).toEqual(["PT Sinar Jaya (contoh)", "Citra (contoh)"]);
    expect(s.find((x) => x.key === NO_TABLE)!.filled).toBe(false);
  });
});

describe("filterRows", () => {
  it("cari nama tanpa peduli huruf besar dan aksen", () => {
    const rows = [...SAMPLE, row({ name: "José (contoh)" })];
    expect(filterRows(rows, { q: "jose" }).map((g) => g.name)).toEqual(["José (contoh)"]);
    expect(filterRows(SAMPLE, { q: "sinar" })).toHaveLength(1);
  });
  it("cari berdasarkan kode dan meja", () => {
    expect(filterRows(SAMPLE, { q: SAMPLE[1].code.toLowerCase() })).toEqual([SAMPLE[1]]);
    expect(filterRows(SAMPLE, { q: "a4" }).map((g) => g.name)).toEqual(["PT Sinar Jaya (contoh)"]);
  });
  it("filter status, termasuk 'datang'", () => {
    expect(filterRows(SAMPLE, { status: "belum" })).toHaveLength(2);
    expect(filterRows(SAMPLE, { status: "datang" })).toHaveLength(4);
    expect(filterRows(SAMPLE, { status: "semua" })).toHaveLength(6);
  });
  it("filter kategori dan meja", () => {
    expect(filterRows(SAMPLE, { category: "VIP" })).toHaveLength(2);
    expect(filterRows(SAMPLE, { category: NO_CATEGORY })).toHaveLength(1);
    expect(filterRows(SAMPLE, { category: "Walk-in" })).toHaveLength(1);
    expect(filterRows(SAMPLE, { table: "A3" })).toHaveLength(2);
    expect(filterRows(SAMPLE, { table: NO_TABLE })).toHaveLength(2); // Eko + walk-in
  });
  it("filter digabung", () => {
    expect(filterRows(SAMPLE, { category: "VIP", status: "hadir", table: "A10", q: "budi" })).toHaveLength(1);
  });
});

describe("sortRows", () => {
  it("urut nama dan pax, naik/turun", () => {
    expect(sortRows(SAMPLE, "pax", "desc")[0].name).toBe("PT Sinar Jaya (contoh)");
    expect(sortRows(SAMPLE, "name")[0].name).toBe("Budi (contoh)");
  });
  it("jam masuk: yang belum datang di akhir saat naik", () => {
    const s = sortRows(SAMPLE, "first_in_at");
    expect(s.at(-1)!.first_in_at).toBeNull();
  });
  it("tidak mengubah array asli", () => {
    const copy = [...SAMPLE];
    sortRows(SAMPLE, "name", "desc");
    expect(SAMPLE).toEqual(copy);
  });
});

describe("filterOptions", () => {
  it("mengumpulkan kategori dan meja unik", () => {
    const o = filterOptions(SAMPLE);
    expect(o.categories).toEqual(["Media", "Mitra", NO_CATEGORY, "VIP", "Walk-in"]);
    expect(o.tables).toEqual(["A3", "A4", "A10", "B1", NO_TABLE]);
  });
});

describe("format waktu WIB", () => {
  it("UTC+7 tanpa bergantung zona waktu mesin", () => {
    expect(formatDateTimeWIB("2026-12-31T11:42:00Z")).toBe("2026-12-31 18:42");
    expect(formatDateTimeWIB("2026-12-31T17:05:00Z")).toBe("2027-01-01 00:05");
    expect(formatTimeWIB("2026-12-31T11:42:00Z")).toBe("18.42");
  });
  it("null atau tidak valid jadi string kosong", () => {
    expect(formatDateTimeWIB(null)).toBe("");
    expect(formatDateTimeWIB("bukan tanggal")).toBe("");
  });
});
