/** Validasi dan pesan galat halaman login (dipisah supaya bisa dites). */

export function normalizeEmail(input: string): string {
  return input.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Kode OTP: 6 digit. Spasi yang ikut tersalin dari email dibuang. */
export function normalizeOtp(input: string): string {
  return input.replace(/\s+/g, "");
}

export function isValidOtp(code: string): boolean {
  return /^\d{6}$/.test(code);
}

/** Ubah galat Supabase Auth jadi pesan bahasa Indonesia untuk panitia. */
export function loginErrorMessage(err: { message?: string; code?: string; status?: number } | null): string {
  if (!err) return "";
  const code = err.code ?? "";
  const msg = (err.message ?? "").toLowerCase();
  if (code === "otp_disabled" || code === "user_not_found" || msg.includes("signups not allowed")) {
    return "Email ini belum terdaftar sebagai panitia. Minta admin menambahkannya.";
  }
  if (code === "otp_expired" || msg.includes("expired") || msg.includes("invalid")) {
    return "Kode salah atau sudah kedaluwarsa. Minta kode baru.";
  }
  if (code === "over_email_send_rate_limit" || err.status === 429) {
    return "Terlalu sering meminta kode. Tunggu sebentar lalu coba lagi.";
  }
  return "Gagal masuk. Periksa koneksi internet lalu coba lagi.";
}
