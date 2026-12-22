// Membuat ikon PWA (PNG) tanpa dependensi: node scripts/pwa/buat-ikon.mjs
// Hasil: public/icons/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
//
// Gambar: latar gelap, tiga "mata" QR putih, dan centang hijau di kanan bawah.
// Semua isi berada di dalam zona aman 80% supaya aman dipakai sebagai ikon maskable.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "public", "icons");

const BG = [15, 23, 42]; // slate-900, sama dengan theme_color
const FG = [255, 255, 255];
const OK = [34, 197, 94]; // green-500

// ---- PNG encoder minimal ---------------------------------------------------
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---- Gambar (koordinat 0..1, supersampling 4x4 untuk tepi halus) -----------
function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Warna di titik (x, y) dalam ruang 0..1. */
function shade(x, y) {
  // Isi digambar di kotak 0.18..0.82 (di dalam zona aman maskable 0.1..0.9).
  const u = (x - 0.18) / 0.64, v = (y - 0.18) / 0.64;
  // Centang hijau di kanan bawah, dengan cincin latar supaya terpisah dari mata QR.
  const cx = 0.79, cy = 0.79, r = Math.hypot(u - cx, v - cy);
  if (r < 0.21) {
    const d = Math.min(
      distToSegment(u, v, 0.7, 0.8, 0.765, 0.865),
      distToSegment(u, v, 0.765, 0.865, 0.885, 0.725),
    );
    return d < 0.035 ? FG : OK;
  }
  if (r < 0.25) return BG;
  // Tiga mata QR: kotak 0.36 dengan cincin dan inti.
  for (const [ox, oy] of [[0, 0], [0.64, 0], [0, 0.64]]) {
    const a = (u - ox) / 0.36, b = (v - oy) / 0.36;
    if (a >= 0 && a <= 1 && b >= 0 && b <= 1) {
      const ring = a < 1 / 7 || a > 6 / 7 || b < 1 / 7 || b > 6 / 7;
      const core = a > 2 / 7 && a < 5 / 7 && b > 2 / 7 && b < 5 / 7;
      return ring || core ? FG : BG;
    }
  }
  return BG;
}

function draw(size) {
  const buf = Buffer.alloc(size * size * 4);
  const S = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const c = shade((x + (sx + 0.5) / S) / size, (y + (sy + 0.5) / S) / size);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const i = (y * size + x) * 4;
      buf[i] = Math.round(r / (S * S));
      buf[i + 1] = Math.round(g / (S * S));
      buf[i + 2] = Math.round(b / (S * S));
      buf[i + 3] = 255;
    }
  }
  return png(size, buf);
}

mkdirSync(OUT, { recursive: true });
for (const [name, size] of [
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["icon-maskable-512.png", 512],
  ["apple-touch-icon.png", 180],
]) {
  writeFileSync(join(OUT, name), draw(size));
  console.log(`dibuat public/icons/${name} (${size}x${size})`);
}
