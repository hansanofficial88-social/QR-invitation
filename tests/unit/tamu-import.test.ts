import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  detectDelimiter,
  parseDelimited,
  parseGuestImport,
  summarizeImport,
} from "@/lib/tamu/import";
import { normalizePhone, parseIntStrict, parseTableLabels, toFields, validateGuest } from "@/lib/tamu/validate";

describe("validateGuest", () => {
  it("menerima data lengkap dan menormalkan", () => {
    const v = validateGuest({
      nama: "  PT  Sinar Jaya ",
      pax: "8",
      jumlah_meja: "2",
      nomor_meja: "a3, A4",
      kategori: "vip",
      no_wa: "0812-3456-7890",
      keterangan: "Datang setelah 19.00",
    });
    expect(v.errors).toEqual({});
    expect(v.data).toEqual({
      name: "PT Sinar Jaya",
      pax: 8,
      table_count: 2,
      table_labels: ["A3", "A4"],
      category: "VIP",
      phone: "081234567890",
      note: "Datang setelah 19.00",
    });
  });

  it("jumlah meja bawaan 1, kolom opsional jadi null", () => {
    const v = validateGuest({ nama: "Budi", pax: "2" });
    expect(v.data).toMatchObject({ table_count: 1, table_labels: [], category: null, phone: null, note: null });
  });

  it("menandai nama kosong, pax salah, meja negatif", () => {
    const v = validateGuest({ nama: " ", pax: "2,5", jumlah_meja: "-1" });
    expect(v.data).toBeNull();
    expect(Object.keys(v.errors).sort()).toEqual(["jumlah_meja", "nama", "pax"]);
  });

  it("pax 0 dan pax kosong ditolak", () => {
    expect(validateGuest({ nama: "A", pax: "0" }).errors.pax).toMatch(/minimal 1/);
    expect(validateGuest({ nama: "A", pax: "" }).errors.pax).toMatch(/wajib/);
  });

  it("peringatan bila nomor meja lebih banyak dari jumlah meja", () => {
    const v = validateGuest({ nama: "A", pax: "4", jumlah_meja: "1", nomor_meja: "A1, A2" });
    expect(v.data).not.toBeNull();
    expect(v.warnings[0]).toMatch(/2 nomor meja/);
  });

  it("nomor meja tidak valid", () => {
    expect(validateGuest({ nama: "A", pax: "1", nomor_meja: "Meja Utama Panjang" }).errors.nomor_meja).toBeTruthy();
  });

  it("toFields kebalikan validateGuest", () => {
    const g = { name: "X", pax: 3, table_count: 2, table_labels: ["B1", "B2"], category: "Mitra", phone: "0811", note: null };
    expect(toFields(g)).toEqual({
      nama: "X", pax: "3", jumlah_meja: "2", nomor_meja: "B1, B2", kategori: "Mitra", no_wa: "0811", keterangan: "",
    });
  });
});

describe("helper", () => {
  it("parseIntStrict", () => {
    expect(parseIntStrict("8")).toBe(8);
    expect(parseIntStrict("8.0")).toBe(8);
    expect(parseIntStrict("8,0")).toBe(8);
    expect(parseIntStrict("8,5")).toBeNull();
    expect(parseIntStrict("delapan")).toBeNull();
  });

  it("parseTableLabels unik dan huruf besar", () => {
    expect(parseTableLabels("a3; A3, b 1")).toEqual(["A3", "B1"]);
    expect(parseTableLabels("")).toEqual([]);
  });

  it("normalizePhone", () => {
    expect(normalizePhone("+62 812-3456-7890").value).toBe("+6281234567890");
    expect(normalizePhone("81234567890")).toMatchObject({ value: "081234567890" });
    expect(normalizePhone("81234567890").warning).toBeTruthy();
    expect(normalizePhone("8,12346E+11").error).toMatch(/ilmiah/);
    expect(normalizePhone("0812abc").error).toBeTruthy();
    expect(normalizePhone("123").error).toMatch(/8 sampai 15/);
  });
});

describe("parser CSV/tempel", () => {
  it("deteksi pemisah", () => {
    expect(detectDelimiter("nama\tpax\n")).toBe("\t");
    expect(detectDelimiter("nama;pax;meja\n")).toBe(";");
    expect(detectDelimiter('nama,pax,"A1; A2"\n')).toBe(",");
  });

  it("kutip, kutip ganda, baris baru di dalam kutip, CRLF, BOM", () => {
    const t = '\uFEFFa,b\r\n"x, y","say ""hi"""\r\n"multi\nline",z';
    expect(parseDelimited(t, ",")).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"'],
      ["multi\nline", "z"],
    ]);
  });

  it("CSV sesuai template dengan header", () => {
    const csv = [
      "nama,pax,jumlah_meja,nomor_meja,kategori,no_wa,keterangan",
      'PT Sinar Jaya,8,2,"A3, A4",VIP,0812000011,Datang setelah 19.00',
      "Budi,,1,,Umum,,",
      "",
      "Siti,2,1,B1,Umum,,",
    ].join("\n");
    const r = parseGuestImport(csv);
    expect(r.hasHeader).toBe(true);
    expect(r.rows.map((x) => x.line)).toEqual([2, 3, 5]);
    expect(r.rows[0].data?.table_labels).toEqual(["A3", "A4"]);
    expect(r.rows[1].errors.pax).toBeTruthy();
    expect(summarizeImport(r.rows)).toMatchObject({ total: 3, valid: 2, invalid: 1, pax: 10 });
  });

  it("tempelan dari Excel/Sheets (tab) tanpa header memakai urutan template", () => {
    const paste = "Rina\t3\t1\tC2\tMitra\t081200000099\tcatatan\nJoko\t1";
    const r = parseGuestImport(paste);
    expect(r.delimiter).toBe("\t");
    expect(r.hasHeader).toBe(false);
    expect(r.rows[0].data).toMatchObject({ name: "Rina", pax: 3, table_labels: ["C2"], category: "Mitra" });
    expect(r.rows[1].data).toMatchObject({ name: "Joko", pax: 1, table_count: 1 });
  });

  it("header Excel Indonesia (;) dengan nama kolom alternatif dan urutan berbeda", () => {
    const csv = "Pax;Nama Tamu;No. WA;Meja;Lain\n4;Ayu;0812 0000 1234;A1;x";
    const r = parseGuestImport(csv);
    expect(r.delimiter).toBe(";");
    expect(r.ignoredColumns).toEqual(["Lain"]);
    expect(r.rows[0].data).toMatchObject({ name: "Ayu", pax: 4, phone: "081200001234", table_labels: ["A1"] });
  });

  it("peringatan nama ganda di file dan nama yang sudah ada", () => {
    const r = parseGuestImport("nama,pax\nBudi,1\nbudi,2\nSiti,1", ["siti"]);
    expect(r.rows[1].warnings).toContain("Nama sama dengan baris 2.");
    expect(r.rows[2].warnings).toContain("Nama ini sudah ada di daftar tamu.");
    expect(r.rows.every((x) => x.data)).toBe(true);
  });

  it("galat tingkat file", () => {
    expect(parseGuestImport("   \n").fileError).toBe("Data kosong.");
    expect(parseGuestImport("nama,kategori\nA,VIP").fileError).toMatch(/pax/);
    expect(parseGuestImport("nama,pax\n").fileError).toMatch(/Tidak ada baris/);
  });

  it("template kosong data/tamu-template.csv terbaca sebagai header tanpa baris", () => {
    const t = readFileSync(join(__dirname, "../../data/tamu-template.csv"), "utf8");
    const r = parseGuestImport(t);
    expect(r.hasHeader).toBe(true);
    expect(r.fileError).toMatch(/Tidak ada baris/);
  });

  it("100 tamu contoh valid semua dan bertanda CONTOH", () => {
    const t = readFileSync(join(__dirname, "../../data/tamu-contoh-100.csv"), "utf8");
    const r = parseGuestImport(t);
    const s = summarizeImport(r.rows);
    expect(s).toMatchObject({ total: 100, valid: 100, invalid: 0 });
    for (const row of r.rows) {
      expect(row.data!.name.startsWith("[CONTOH] ")).toBe(true);
      expect(row.data!.note).toMatch(/DATA CONTOH/);
    }
  });
});
