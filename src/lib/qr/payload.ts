// Isi QR undangan (M3). Hanya kode, tanpa data pribadi: `CHK:<KODE>`.

export const QR_PREFIX = "CHK:";

/** Alfabet kode: tanpa 0/O, 1/I/L (sama dengan constraint guests.code). */
export const CODE_RE = /^[A-HJ-KM-NP-Z2-9]{6}$/;

export function isValidCode(code: string): boolean {
  return CODE_RE.test(code);
}

/** Teks yang dimasukkan ke QR. Melempar galat kalau kode tidak sah. */
export function qrPayload(code: string): string {
  const c = code.trim().toUpperCase();
  if (!isValidCode(c)) throw new Error(`Kode undangan tidak sah: ${code}`);
  return QR_PREFIX + c;
}

/** Kebalikan qrPayload: ambil kode dari hasil scan, atau null kalau bukan QR undangan. */
export function parseQrPayload(text: string): string | null {
  const t = text.trim().toUpperCase();
  if (!t.startsWith(QR_PREFIX)) return null;
  const c = t.slice(QR_PREFIX.length);
  return isValidCode(c) ? c : null;
}
