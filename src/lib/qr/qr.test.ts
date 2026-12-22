// Tes M3: isi QR, teks kartu, tautan WA, dan kartu PNG yang benar-benar terbaca.
// Data di sini DATA CONTOH, bukan tamu asli.
import { createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { cardHeight, drawCard, fitText, type CardCtx } from "./card";
import { cardFileName, eventSubline, paxTableLine, type CardEvent, type CardGuest } from "./format";
import { parseQrPayload, qrPayload } from "./payload";
import { waInviteText, waNumber, waShareUrl } from "./wa";

const EVENT: CardEvent = {
  name: "Grand Opening Toko Contoh",
  event_date: "2027-01-09",
  venue: "Jl. Contoh No. 1",
  card_text: null,
};
const GUEST: CardGuest = {
  code: "K7P2QX",
  name: "PT Sinar Jaya (CONTOH)",
  pax: 8,
  table_count: 2,
  table_labels: ["A3", "A4"],
  phone: "0812-3456-7890",
};

function render(width: number, guest: CardGuest, event: CardEvent = EVENT) {
  const h = cardHeight(width);
  const canvas = createCanvas(width, h);
  const ctx = canvas.getContext("2d");
  drawCard(ctx as unknown as CardCtx, width, guest, event);
  return { canvas, ctx, h };
}

function decode(ctx: SKRSContext2D, w: number, h: number): string | null {
  const img = ctx.getImageData(0, 0, w, h);
  return jsQR(new Uint8ClampedArray(img.data.buffer), w, h)?.data ?? null;
}

describe("isi QR", () => {
  it("hanya CHK:<KODE>, huruf besar", () => {
    expect(qrPayload("k7p2qx")).toBe("CHK:K7P2QX");
    expect(qrPayload(" K7P2QX ")).toBe("CHK:K7P2QX");
  });
  it("menolak kode di luar alfabet (0/O, 1/I/L) atau panjang salah", () => {
    for (const bad of ["K7P2Q0", "K7P2QO", "K7P2Q1", "K7P2QI", "K7P2QL", "K7P2Q", "K7P2QXX", ""]) {
      expect(() => qrPayload(bad)).toThrow();
    }
  });
  it("parseQrPayload kebalikan qrPayload", () => {
    expect(parseQrPayload("CHK:K7P2QX")).toBe("K7P2QX");
    expect(parseQrPayload("chk:k7p2qx\n")).toBe("K7P2QX");
    expect(parseQrPayload("K7P2QX")).toBeNull();
    expect(parseQrPayload("https://contoh.id")).toBeNull();
  });
});

describe("teks kartu", () => {
  it("pax dan meja", () => {
    expect(paxTableLine(GUEST)).toBe("8 PAX · Meja A3, A4");
    expect(paxTableLine({ pax: 2, table_count: 1, table_labels: [] })).toBe("2 PAX · 1 meja");
    expect(paxTableLine({ pax: 2, table_count: 0, table_labels: null })).toBe("2 PAX");
  });
  it("tanggal Indonesia dan lokasi", () => {
    expect(eventSubline(EVENT)).toBe("Sabtu, 9 Januari 2027 · Jl. Contoh No. 1");
    expect(eventSubline({ name: "X" })).toBe("");
  });
  it("nama file aman", () => {
    expect(cardFileName(GUEST)).toBe("kartu-K7P2QX-pt-sinar-jaya-contoh.png");
    expect(cardFileName({ code: "ABCDEF", name: "***" })).toBe("kartu-ABCDEF.png");
  });
});

describe("Bagikan ke WA", () => {
  it("normalisasi nomor ke format wa.me", () => {
    expect(waNumber("0812-3456-7890")).toBe("6281234567890");
    expect(waNumber("+62 812 3456 7890")).toBe("6281234567890");
    expect(waNumber("6281234567890")).toBe("6281234567890");
    expect(waNumber("81234567890")).toBe("6281234567890");
    expect(waNumber("+6591234567")).toBe("6591234567");
    expect(waNumber("")).toBeNull();
    expect(waNumber(null)).toBeNull();
    expect(waNumber("123")).toBeNull();
  });
  it("pakai nomor tamu kalau ada, teks berisi undangan dan kode", () => {
    const url = new URL(waShareUrl(GUEST, EVENT));
    expect(url.origin + url.pathname).toBe("https://wa.me/6281234567890");
    const text = url.searchParams.get("text")!;
    expect(text).toBe(waInviteText(GUEST, EVENT));
    expect(text).toContain("K7P2QX");
    expect(text).toContain("Grand Opening Toko Contoh");
    expect(text).toContain("8 PAX · Meja A3, A4");
  });
  it("tanpa nomor: wa.me tanpa tujuan", () => {
    expect(waShareUrl({ ...GUEST, phone: null }, EVENT)).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });
});

describe("kartu PNG 3:4", () => {
  it("rasio 3:4", () => {
    expect(cardHeight(1200)).toBe(1600);
    expect(cardHeight(600)).toBe(800);
  });

  it("QR di kartu unduhan (1200×1600) terbaca sebagai CHK:<KODE>", () => {
    const { ctx, h } = render(1200, GUEST);
    expect(decode(ctx, 1200, h)).toBe("CHK:K7P2QX");
  });

  it("QR di kartu lembar cetak (620 px ≈ 52,5 mm @300 dpi) terbaca", () => {
    const { ctx, h } = render(620, GUEST);
    expect(decode(ctx, 620, h)).toBe("CHK:K7P2QX");
  });

  it("tetap terbaca setelah diperkecil (mirip foto kamera jauh)", () => {
    const { canvas, h } = render(1200, GUEST);
    const small = createCanvas(300, h / 4);
    const sctx = small.getContext("2d");
    sctx.drawImage(canvas, 0, 0, 300, h / 4);
    expect(decode(sctx, 300, h / 4)).toBe("CHK:K7P2QX");
  });

  it("nama, acara, dan instruksi panjang tidak merusak QR", () => {
    const long: CardGuest = {
      ...GUEST,
      code: "ABCDEF",
      name: "Keluarga Besar Bapak Haji Muhammad Abdurrahman Wijayakusuma beserta Rombongan Arisan (CONTOH)",
      table_labels: ["A1", "A2", "A3", "A4", "B1", "B2", "B3", "B4", "C1", "C2"],
      pax: 40,
    };
    const ev: CardEvent = {
      name: "Grand Opening Cabang Baru Restoran Nusantara Rasa Sejati Kota Contoh",
      event_date: "2027-01-09",
      venue: "Gedung Serbaguna Contoh, Jalan Panjang Sekali Nomor 123",
      card_text:
        "Tunjukkan QR ini kepada panitia di pintu masuk. Satu QR berlaku untuk seluruh rombongan sesuai jumlah pax.",
    };
    for (const w of [1200, 620]) {
      const { ctx, h } = render(w, long, ev);
      expect(decode(ctx, w, h)).toBe("CHK:ABCDEF");
    }
  });

  it("isi QR tidak memuat data pribadi", () => {
    const { ctx, h } = render(1200, GUEST);
    const data = decode(ctx, 1200, h)!;
    expect(data).not.toContain("Sinar");
    expect(data).not.toContain("0812");
    expect(data).toMatch(/^CHK:[A-HJ-KM-NP-Z2-9]{6}$/);
  });
});

describe("fitText", () => {
  it("mengecilkan huruf dan membatasi jumlah baris", () => {
    const ctx = createCanvas(10, 10).getContext("2d") as unknown as CardCtx;
    const short = fitText(ctx, "Halo", 500, 60, 20, 2);
    expect(short).toEqual({ lines: ["Halo"], size: 60 });
    const long = fitText(ctx, "kata ".repeat(200), 300, 60, 20, 2);
    expect(long.size).toBe(20);
    expect(long.lines).toHaveLength(2);
    expect(long.lines[1].endsWith("…")).toBe(true);
    for (const l of long.lines) expect(ctx.measureText(l).width).toBeLessThanOrEqual(300);
  });
});

describe("lembar cetak A4", () => {
  it("12 kartu 3:4 per halaman dan muat di A4", async () => {
    const { SHEET, CARDS_PER_PAGE } = await import("./sheet");
    expect(CARDS_PER_PAGE).toBe(12);
    expect(SHEET.cardH / SHEET.cardW).toBeCloseTo(4 / 3, 5);
    expect(SHEET.cols * SHEET.cardW).toBeLessThanOrEqual(SHEET.pageW - 10); // sisa margin ≥ 5 mm
    expect(SHEET.rows * SHEET.cardH).toBeLessThanOrEqual(SHEET.pageH - 10);
    expect(SHEET.cardPx / (SHEET.cardW / 25.4)).toBeGreaterThanOrEqual(295); // ≈300 dpi
  });
  it("paginate dan chunk", async () => {
    const { paginate, chunk } = await import("./sheet");
    const items = Array.from({ length: 25 }, (_, i) => i);
    expect(paginate(items).map((p) => p.length)).toEqual([12, 12, 1]);
    expect(chunk(items, 10).map((p) => p.length)).toEqual([10, 10, 5]);
    expect(paginate([])).toEqual([]);
  });
  it("parseIds hanya menerima UUID, tanpa duplikat", async () => {
    const { parseIds } = await import("./sheet");
    const a = "3f2b8c1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f";
    const b = "00000000-0000-4000-8000-000000000001";
    expect(parseIds(`${a}, ${b},${a},bukan-uuid,`)).toEqual([a, b]);
    expect(parseIds(null)).toEqual([]);
  });
});

describe("pratinjau layar", () => {
  it("lembar A4 diperkecil agar muat di HP 360px, tidak diperbesar di laptop", async () => {
    const { previewScale, SHEET_PX } = await import("./sheet");
    expect(SHEET_PX).toBeCloseTo(793.7, 0);
    expect(previewScale(360) * SHEET_PX).toBeLessThanOrEqual(360 - 16 + 0.01);
    expect(previewScale(1440)).toBe(1);
  });
});
