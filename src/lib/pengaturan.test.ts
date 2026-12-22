import { describe, expect, it } from "vitest";
import { formatEventDate, LIMITS, parseSettings } from "./pengaturan";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

describe("parseSettings", () => {
  it("merapikan spasi dan mengosongkan field opsional jadi null", () => {
    const r = parseSettings(fd({ name: "  Grand   Opening  (contoh) ", event_date: "", venue: " ", card_text: "" }));
    expect(r).toEqual({ ok: true, value: { name: "Grand Opening (contoh)", event_date: null, venue: null, card_text: null } });
  });
  it("teks kartu boleh beberapa baris", () => {
    const r = parseSettings(fd({ name: "Acara", card_text: "Baris 1\r\nBaris 2" }));
    expect(r.ok && r.value.card_text).toBe("Baris 1\nBaris 2");
  });
  it("nama wajib", () => {
    expect(parseSettings(fd({ name: "  " }))).toEqual({ ok: false, errors: { name: "Nama acara wajib diisi." } });
    expect(parseSettings(new FormData())).toMatchObject({ ok: false });
  });
  it("tanggal harus valid", () => {
    expect(parseSettings(fd({ name: "A", event_date: "2026-02-30" }))).toMatchObject({ ok: false, errors: { event_date: expect.any(String) } });
    expect(parseSettings(fd({ name: "A", event_date: "31/12/2026" }))).toMatchObject({ ok: false });
    expect(parseSettings(fd({ name: "A", event_date: "2026-12-31" }))).toMatchObject({ ok: true, value: { event_date: "2026-12-31" } });
  });
  it("batas panjang", () => {
    const r = parseSettings(fd({ name: "x".repeat(LIMITS.name + 1), card_text: "y".repeat(LIMITS.card_text + 1) }));
    expect(r).toMatchObject({ ok: false, errors: { name: expect.any(String), card_text: expect.any(String) } });
  });
});

describe("formatEventDate", () => {
  it("format Indonesia", () => {
    expect(formatEventDate("2026-12-31")).toBe("Kamis, 31 Desember 2026");
    expect(formatEventDate(null)).toBe("");
  });
});
