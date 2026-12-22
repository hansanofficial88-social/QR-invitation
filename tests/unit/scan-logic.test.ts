import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET,
  classify,
  createDeduper,
  defaultPax,
  errorCode,
  errorText,
  isOverQuota,
  isWellFormedCode,
  normalizeCode,
  type GuestLookup,
} from "@/lib/scan/logic";

const g = (pax: number, pax_in: number): GuestLookup => ({
  id: "x",
  code: "K7P2QX",
  name: "[CONTOH] PT Sinar Jaya",
  category: "VIP",
  pax,
  pax_in,
  pax_left: Math.max(pax - pax_in, 0),
  table_labels: ["A3", "A4"],
  note: null,
  is_walkin: false,
  first_in_at: null,
  history: [],
});

describe("normalizeCode", () => {
  it("membuang prefiks CHK:, spasi, dan menjadikan huruf besar", () => {
    expect(normalizeCode("CHK:K7P2QX")).toBe("K7P2QX");
    expect(normalizeCode(" chk:k7p2qx ")).toBe("K7P2QX");
    expect(normalizeCode("k7p 2qx")).toBe("K7P2QX");
  });
  it("memvalidasi alfabet 31 simbol", () => {
    expect(CODE_ALPHABET).toHaveLength(31);
    expect(isWellFormedCode("K7P2QX")).toBe(true);
    expect(isWellFormedCode("K0P2QX")).toBe(false); // 0
    expect(isWellFormedCode("KIP2QX")).toBe(false); // I
    expect(isWellFormedCode("KLP2QX")).toBe(false); // L
    expect(isWellFormedCode("KOP2QX")).toBe(false); // O
    expect(isWellFormedCode("K7P2Q")).toBe(false);
  });
});

describe("classify dan stepper", () => {
  it("empat kondisi", () => {
    expect(classify(null)).toBe("unknown");
    expect(classify(g(8, 0))).toBe("valid");
    expect(classify(g(8, 4))).toBe("partial");
    expect(classify(g(8, 8))).toBe("full");
    expect(classify(g(8, 9))).toBe("full");
  });
  it("stepper bawaan = sisa pax (minimal 1)", () => {
    expect(defaultPax(g(8, 0))).toBe(8);
    expect(defaultPax(g(8, 5))).toBe(3);
    expect(defaultPax(g(8, 8))).toBe(1);
  });
  it("deteksi kelebihan pax", () => {
    expect(isOverQuota(g(8, 4), 4)).toBe(false);
    expect(isOverQuota(g(8, 4), 5)).toBe(true);
  });
});

describe("createDeduper: scan sama dalam 4 detik diabaikan", () => {
  it("mengabaikan kode sama < 4 detik, menerima kode lain", () => {
    const d = createDeduper();
    expect(d.accept("CHK:AAAAAA", 0)).toBe(true);
    expect(d.accept("CHK:AAAAAA", 1000)).toBe(false);
    expect(d.accept("CHK:BBBBBB", 1500)).toBe(true);
    expect(d.accept("CHK:AAAAAA", 1600)).toBe(true);
  });
  it("jendela bergeser selama QR masih terlihat, lalu menerima lagi setelah hilang 4 detik", () => {
    const d = createDeduper();
    expect(d.accept("X", 0)).toBe(true);
    expect(d.accept("X", 3000)).toBe(false);
    expect(d.accept("X", 6000)).toBe(false);
    expect(d.accept("X", 10001)).toBe(true);
  });
});

describe("pesan galat", () => {
  it("memetakan kode galat database ke bahasa Indonesia", () => {
    expect(errorCode("MELEBIHI_JATAH")).toBe("MELEBIHI_JATAH");
    expect(errorText("KODE_TIDAK_DIKENAL")).toMatch(/tidak ada di daftar/);
    expect(errorText("TypeError: Failed to fetch")).toMatch(/Gagal terhubung/);
  });
});
