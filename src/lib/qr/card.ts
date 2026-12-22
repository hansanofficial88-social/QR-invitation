// Gambar kartu QR undangan 3:4 ke canvas (M3).
// Tidak bergantung pada DOM: dipakai di browser (unduh PNG, lembar cetak) dan di
// test Node (@napi-rs/canvas) untuk membuktikan QR di kartu terbaca sebagai CHK:<KODE>.
import QRCode from "qrcode";
import { cardInstruction, eventName, eventSubline, paxTableLine, type CardEvent, type CardGuest } from "./format";
import { qrPayload } from "./payload";

/** Bagian CanvasRenderingContext2D yang dipakai (cocok untuk browser dan @napi-rs/canvas). */
export interface CardCtx {
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  font: string;
  textAlign: string;
  textBaseline: string;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
}

export const CARD_RATIO = 4 / 3; // tinggi / lebar
export const CARD_PNG_WIDTH = 1200; // unduhan: 1200 × 1600 px

export function cardHeight(width: number): number {
  return Math.round(width * CARD_RATIO);
}

const FONT = 'Arial, "Helvetica Neue", Helvetica, sans-serif';
const INK = "#111111";
const MUTED = "#555555";

type Fit = { lines: string[]; size: number };

/** Bungkus teks per kata ke paling banyak maxLines baris, kecilkan huruf sampai muat. */
export function fitText(
  ctx: Pick<CardCtx, "font" | "measureText">,
  text: string,
  maxWidth: number,
  maxSize: number,
  minSize: number,
  maxLines: number,
  weight = "700",
): Fit {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const sizes: number[] = [];
  for (let s = maxSize; s > minSize; s *= 0.92) sizes.push(s);
  sizes.push(minSize);
  for (const size of sizes) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const lines = wrap(ctx, words, maxWidth);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxWidth)) {
      return { lines, size };
    }
  }
  // Tetap tidak muat di ukuran terkecil: ambil maxLines baris, potong dengan elipsis.
  const all = wrap(ctx, words, maxWidth);
  const lines = all.slice(0, maxLines);
  const last = lines.length - 1;
  lines[last] = ellipsize(ctx, lines[last] + (all.length > maxLines ? "…" : ""), maxWidth);
  return { lines, size: minSize };
}

function wrap(ctx: Pick<CardCtx, "measureText">, words: string[], maxWidth: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (!cur || ctx.measureText(next).width <= maxWidth) cur = next;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

function ellipsize(ctx: Pick<CardCtx, "measureText">, s: string, maxWidth: number): string {
  if (ctx.measureText(s).width <= maxWidth) return s;
  let t = s.replace(/…$/, "");
  while (t.length > 1 && ctx.measureText(t + "…").width > maxWidth) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

/** Matriks modul QR untuk kode tamu (ECC M: tahan sedikit kusut/lipatan kertas). */
export function qrMatrix(code: string): { size: number; get(row: number, col: number): boolean } {
  const qr = QRCode.create(qrPayload(code), { errorCorrectionLevel: "M" });
  const { size, data } = qr.modules;
  return { size, get: (r, c) => data[r * size + c] === 1 };
}

/**
 * Gambar satu kartu di (0,0) berukuran width × width·4/3.
 * Dari atas: nama acara, tanggal·lokasi, QR, nama tamu, pax·meja, kode, instruksi.
 * Teks diukur dulu; QR mengisi sisa tinggi (maks. 64% lebar) supaya tidak ada yang bertumpuk.
 */
export function drawCard(ctx: CardCtx, width: number, guest: CardGuest, event: CardEvent): void {
  const W = width;
  const H = cardHeight(W);
  const u = W / 100; // satuan relatif lebar
  const pad = 7 * u;
  const inner = W - 2 * pad;
  const cx = W / 2;
  const LH = 1.18; // tinggi baris relatif ukuran huruf

  // 1) Ukur blok teks.
  const title = fitText(ctx, eventName(event), inner, 7.5 * u, 4.5 * u, 2, "800");
  const subText = eventSubline(event);
  const sub = subText ? fitText(ctx, subText, inner, 3.6 * u, 2.6 * u, 1, "400") : null;
  const name = fitText(ctx, guest.name, inner, 7 * u, 4 * u, 2, "700");
  const pax = fitText(ctx, paxTableLine(guest), inner, 4.8 * u, 3.2 * u, 2, "700");
  const ins = fitText(ctx, cardInstruction(event), inner, 3.2 * u, 2.4 * u, 2, "400");
  const codeSize = 5.2 * u;
  const h = (f: Fit) => f.lines.length * f.size * LH;

  const gap = 3 * u;
  const textH =
    h(title) + (sub ? h(sub) : 0) + h(name) + h(pax) + codeSize * LH + h(ins) + gap * 4;

  // 2) Ukuran QR dari sisa ruang; piksel modul dibulatkan agar tajam.
  const m = qrMatrix(guest.code);
  const qrBox = Math.min(64 * u, H - 2 * pad - textH);
  const cell = Math.max(1, Math.floor(qrBox / m.size));
  const qrPx = cell * m.size;

  // 3) Gambar.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1, 0.6 * u);
  ctx.strokeRect(3 * u, 3 * u, W - 6 * u, H - 6 * u);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // Sisa ruang vertikal dibagi rata di atas dan bawah QR.
  const slack = Math.max(0, H - 2 * pad - textH - qrPx) / 2;
  let y = pad;
  const block = (f: Fit, weight: string, color: string) => {
    ctx.font = `${weight} ${f.size}px ${FONT}`;
    ctx.fillStyle = color;
    for (const line of f.lines) {
      y += f.size * LH;
      ctx.fillText(line, cx, y - f.size * (LH - 1) * 0.9);
    }
  };

  block(title, "800", INK);
  if (sub) block(sub, "400", MUTED);
  y += gap + slack;

  ctx.fillStyle = INK;
  const qrX = Math.round(cx - qrPx / 2);
  const qrY = Math.round(y);
  for (let r = 0; r < m.size; r++) {
    for (let c = 0; c < m.size; c++) {
      if (m.get(r, c)) ctx.fillRect(qrX + c * cell, qrY + r * cell, cell, cell);
    }
  }
  y = qrY + qrPx + gap;

  block(name, "700", INK);
  block(pax, "700", INK);
  y += gap / 2;

  ctx.font = `700 ${codeSize}px "Courier New", Courier, monospace`;
  ctx.fillStyle = INK;
  y += codeSize * LH;
  ctx.fillText(`KODE ${guest.code.split("").join(" ")}`, cx, y - codeSize * (LH - 1) * 0.9);

  // Instruksi menempel di dasar kartu.
  y = Math.max(y + gap / 2, H - pad - h(ins));
  block(ins, "400", MUTED);
}
