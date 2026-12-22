// Logika murni halaman /scan (tanpa DOM, tanpa Supabase) supaya mudah diuji.
import { CODE_RE, QR_PREFIX } from "@/lib/qr/payload";

export { CODE_RE, QR_PREFIX };

/** 31 simbol: tanpa 0/O dan 1/I/L. Sama dengan regex di tabel guests. */
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const DEDUPE_MS = 4000;

/** Ubah isi QR atau ketikan panitia menjadi kode undangan. "chk: k7p2qx " -> "K7P2QX". */
export function normalizeCode(raw: string): string {
  return raw
    .trim()
    .replace(new RegExp(`^${QR_PREFIX}`, "i"), "")
    .replace(/\s+/g, "")
    .toUpperCase();
}

export function isWellFormedCode(code: string): boolean {
  return CODE_RE.test(code);
}

export type CheckinHistory = {
  id: string;
  pax_in: number;
  scanned_at: string;
  is_over_quota: boolean;
};

export type GuestLookup = {
  id: string;
  code: string;
  name: string;
  category: string | null;
  pax: number;
  pax_in: number;
  pax_left: number;
  table_labels: string[];
  note: string | null;
  is_walkin: boolean;
  first_in_at: string | null;
  history: CheckinHistory[];
};

/** Empat kondisi hasil scan (PRD 6.3). */
export type ScanState = "valid" | "partial" | "full" | "unknown";

export function classify(guest: GuestLookup | null): ScanState {
  if (!guest) return "unknown";
  if (guest.pax_in <= 0) return "valid";
  if (guest.pax_in < guest.pax) return "partial";
  return "full";
}

/** Nilai awal stepper "orang yang masuk": sisa pax, minimal 1. */
export function defaultPax(guest: GuestLookup | null): number {
  if (!guest) return 1;
  return Math.max(1, guest.pax_left);
}

/** Apakah jumlah yang akan masuk melebihi jatah (butuh konfirmasi panitia). */
export function isOverQuota(guest: GuestLookup, paxToEnter: number): boolean {
  return guest.pax_in + paxToEnter > guest.pax;
}

/**
 * Penyaring scan dobel. Kode yang sama diabaikan selama masih terlihat dalam
 * jendela 4 detik (jendela bergeser: setiap kali terlihat lagi, waktunya diperbarui),
 * jadi QR yang dibiarkan di depan kamera tidak memicu hasil berulang.
 */
export function createDeduper(windowMs = DEDUPE_MS) {
  let last = "";
  let lastAt = -Infinity;
  return {
    /** true = proses scan ini; false = abaikan. */
    accept(text: string, now: number): boolean {
      const same = text === last && now - lastAt < windowMs;
      last = text;
      lastAt = now;
      return !same;
    },
    reset() {
      last = "";
      lastAt = -Infinity;
    },
  };
}

const ERROR_TEXT: Record<string, string> = {
  BELUM_LOGIN: "Sesi login habis. Silakan masuk lagi.",
  BUKAN_PANITIA: "Akun ini belum terdaftar sebagai panitia. Minta admin menambahkan.",
  KODE_TIDAK_DIKENAL: "Kode tidak ada di daftar tamu.",
  PAX_TIDAK_VALID: "Jumlah orang minimal 1.",
  MELEBIHI_JATAH: "Jumlah melebihi sisa jatah. Data mungkin baru diubah HP lain, atau kelebihan pax perlu admin.",
  NAMA_WAJIB: "Nama wajib diisi.",
  ACARA_BELUM_ADA: "Acara belum dibuat. Isi dulu di Pengaturan.",
  CHECKIN_TIDAK_ADA: "Check-in tidak ditemukan.",
  SUDAH_DIBATALKAN: "Check-in ini sudah dibatalkan.",
};

/** Ambil kode galat dari pesan Postgres (mis. "MELEBIHI_JATAH"). */
export function errorCode(message: string | undefined | null): string | null {
  if (!message) return null;
  const m = message.match(/[A-Z]+(?:_[A-Z]+)+/);
  return m && m[0] in ERROR_TEXT ? m[0] : null;
}

export function errorText(message: string | undefined | null): string {
  const code = errorCode(message);
  if (code) return ERROR_TEXT[code];
  if (message && /fetch|network|Failed to/i.test(message)) {
    return "Gagal terhubung ke server. Cek sinyal lalu coba lagi.";
  }
  return message || "Terjadi kesalahan. Coba lagi.";
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** "4 dari 8 pax masuk 18.42" untuk tiap riwayat check-in. */
export function historyLines(guest: GuestLookup): string[] {
  let running = 0;
  return guest.history.map((h) => {
    running += h.pax_in;
    const over = h.is_over_quota ? " (kelebihan)" : "";
    return `${h.pax_in} pax masuk ${formatTime(h.scanned_at)}${over} · total ${running} dari ${guest.pax}`;
  });
}

export function tablesText(labels: string[] | null | undefined): string {
  return labels && labels.length ? `Meja ${labels.join(", ")}` : "Meja belum ditentukan";
}
