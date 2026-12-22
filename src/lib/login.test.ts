import { describe, expect, it } from "vitest";
import { isValidEmail, isValidOtp, loginErrorMessage, normalizeEmail, normalizeOtp } from "./login";

describe("login", () => {
  it("menormalkan dan memvalidasi email", () => {
    expect(normalizeEmail("  Admin@Contoh.TEST ")).toBe("admin@contoh.test");
    expect(isValidEmail("admin@contoh.test")).toBe(true);
    expect(isValidEmail("admin@contoh")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });

  it("menerima kode 6 digit, termasuk yang tersalin dengan spasi", () => {
    expect(isValidOtp(normalizeOtp("123 456"))).toBe(true);
    expect(isValidOtp("12345")).toBe(false);
    expect(isValidOtp("12a456")).toBe(false);
  });

  it("memberi pesan bahasa Indonesia untuk galat umum", () => {
    expect(loginErrorMessage({ code: "otp_disabled" })).toMatch(/belum terdaftar/);
    expect(loginErrorMessage({ message: "Signups not allowed for otp" })).toMatch(/belum terdaftar/);
    expect(loginErrorMessage({ code: "otp_expired" })).toMatch(/kedaluwarsa/);
    expect(loginErrorMessage({ status: 429 })).toMatch(/Terlalu sering/);
    expect(loginErrorMessage({ message: "fetch failed" })).toMatch(/koneksi/);
    expect(loginErrorMessage(null)).toBe("");
  });
});
