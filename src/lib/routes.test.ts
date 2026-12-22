import { describe, expect, it } from "vitest";
import { NAV_ITEMS, isPublicPath, safeNext } from "./routes";

describe("routes", () => {
  it("hanya /login dan /auth/* yang publik", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/auth/keluar")).toBe(true);
    expect(isPublicPath("/")).toBe(false);
    expect(isPublicPath("/scan")).toBe(false);
    expect(isPublicPath("/loginx")).toBe(false);
  });

  it("safeNext menolak URL luar dan kembali ke /scan", () => {
    expect(safeNext(null)).toBe("/scan");
    expect(safeNext("https://jahat.test")).toBe("/scan");
    expect(safeNext("//jahat.test")).toBe("/scan");
    expect(safeNext("/\\jahat.test")).toBe("/scan");
    expect(safeNext("/login")).toBe("/scan");
    expect(safeNext("/tamu?q=a")).toBe("/tamu?q=a");
  });

  it("nav berisi Scan, Tamu, Rekap, Pengaturan dan tepat satu yang aktif", () => {
    expect(NAV_ITEMS.map((n) => n.label)).toEqual(["Scan", "Tamu", "Rekap", "Pengaturan"]);
    for (const path of ["/scan", "/tamu", "/tamu/cetak", "/", "/pengaturan"]) {
      expect(NAV_ITEMS.filter((n) => n.match(path))).toHaveLength(1);
    }
  });
});
