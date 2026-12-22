import { describe, expect, it } from "vitest";
import { BOM, escapeCell, rekapCsv, rekapFilename, toCsv } from "./csv";
import type { GuestStatusRow } from "./rekap";

// DATA CONTOH untuk pengujian, bukan daftar tamu asli.
const base: GuestStatusRow = {
  id: "1", event_id: "ev", code: "K7P2QX", name: "PT Sinar Jaya (contoh)", pax: 8, table_count: 2,
  table_labels: ["A3", "A4"], category: "Mitra", phone: "0812000", note: null, is_walkin: false,
  created_at: "2026-12-31T10:00:00Z", pax_in: 9, pax_left: 0, first_in_at: "2026-12-31T11:42:00Z",
};

describe("escapeCell", () => {
  it("mengutip sel yang berisi pemisah, kutip, atau baris baru", () => {
    expect(escapeCell("A3, A4", ",")).toBe('"A3, A4"');
    expect(escapeCell("A3, A4", ";")).toBe("A3, A4");
    expect(escapeCell("a;b", ";")).toBe('"a;b"');
    expect(escapeCell('Dia bilang "hai"', ";")).toBe('"Dia bilang ""hai"""');
    expect(escapeCell("baris1\nbaris2", ";")).toBe('"baris1\nbaris2"');
  });
  it("mencegah formula injection", () => {
    expect(escapeCell("=HYPERLINK(\"x\")", ";")).toBe(`"'=HYPERLINK(""x"")"`);
    expect(escapeCell("+62812", ";")).toBe("'+62812");
    expect(escapeCell("-", ";")).toBe("'-");
    expect(escapeCell("@x", ";")).toBe("'@x");
  });
  it("angka tetap angka, null jadi kosong", () => {
    expect(escapeCell(8, ";")).toBe("8");
    expect(escapeCell(-1, ";")).toBe("-1");
    expect(escapeCell(null, ";")).toBe("");
    expect(escapeCell(undefined, ";")).toBe("");
  });
  it("kode yang mirip angka ilmiah dipaksa jadi teks", () => {
    expect(escapeCell("234E56", ";", { keepText: true })).toBe('="234E56"');
    expect(escapeCell("234567", ";", { keepText: true })).toBe('="234567"');
    expect(escapeCell("K7P2QX", ";", { keepText: true })).toBe("K7P2QX");
  });
});

describe("toCsv", () => {
  it("diawali BOM UTF-8, baris CRLF", () => {
    const csv = toCsv([{ a: "é" }], [{ header: "Kolom", value: (r) => r.a }]);
    expect(csv.startsWith(BOM)).toBe(true);
    expect(csv).toBe(`${BOM}Kolom\r\né\r\n`);
    // BOM benar-benar EF BB BF setelah di-encode
    const bytes = new TextEncoder().encode(csv);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });
});

describe("rekapCsv", () => {
  it("kolom sesuai PRD 6.5 dan nilai terformat", () => {
    const lines = rekapCsv([base]).slice(1).split("\r\n");
    expect(lines[0]).toBe(
      "Nama;Kode;Kategori;Meja;Jumlah meja;Pax undangan;Pax hadir;Lebih dari jatah;Jam masuk pertama (WIB);Status;Keterangan",
    );
    expect(lines[1]).toBe("PT Sinar Jaya (contoh);K7P2QX;Mitra;A3, A4;2;8;9;1;2026-12-31 18:42;Lebih dari jatah;");
    expect(lines[2]).toBe("");
  });
  it("pemisah koma mengutip daftar meja", () => {
    const line = rekapCsv([base], ",").split("\r\n")[1];
    expect(line).toContain(',"A3, A4",');
  });
  it("walk-in: kategori Walk-in, pax undangan kosong", () => {
    const line = rekapCsv([{ ...base, is_walkin: true, category: null, table_labels: [], pax_in: 2 }]).split("\r\n")[1];
    expect(line).toBe("PT Sinar Jaya (contoh);K7P2QX;Walk-in;;2;;2;;2026-12-31 18:42;Walk-in;");
  });
  it("tidak mengekspor nomor WA", () => {
    expect(rekapCsv([base])).not.toContain("0812000");
  });
});

describe("rekapFilename", () => {
  it("slug nama acara + cap waktu WIB", () => {
    expect(rekapFilename("Grand Opening Café Ñ!", new Date("2026-12-31T11:42:00Z"))).toBe(
      "rekap-grand-opening-cafe-n-20261231-1842.csv",
    );
    expect(rekapFilename(null, new Date("2026-12-31T11:42:00Z"))).toBe("rekap-acara-20261231-1842.csv");
  });
});
