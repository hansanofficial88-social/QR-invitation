// Tata letak lembar cetak A4 (M3). Murni, diuji di qr.test.ts.

export const SHEET = {
  pageW: 210, // mm, A4 tegak
  pageH: 297,
  cols: 3,
  rows: 4,
  cardW: 52.5, // mm; 3:4 → tinggi 70 mm
  cardH: 70,
  /** Lebar PNG kartu cetak: 52,5 mm @ 300 dpi ≈ 620 px. */
  cardPx: 620,
} as const;

/** Lebar A4 dalam px CSS (96 dpi). */
export const SHEET_PX = (SHEET.pageW / 25.4) * 96;

/** Skala pratinjau supaya lembar A4 muat di layar (maks. 1, sisakan 16 px). */
export function previewScale(viewportWidth: number): number {
  return Math.min(1, Math.max(0.2, (viewportWidth - 16) / SHEET_PX));
}

export const CARDS_PER_PAGE = SHEET.cols * SHEET.rows; // 12

/** Bagi daftar ke halaman berisi 12 kartu. */
export function paginate<T>(items: T[], perPage = CARDS_PER_PAGE): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
  return pages;
}

/** Potong daftar id jadi beberapa bagian (filter `in` PostgREST lewat URL, jangan terlalu panjang). */
export function chunk<T>(items: T[], size = 100): T[][] {
  return paginate(items, size);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ambil id tamu dari ?ids=a,b,c (abaikan yang bukan UUID, buang duplikat). */
export function parseIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return [...new Set(raw.split(",").map((s) => s.trim()).filter((s) => UUID_RE.test(s)))];
}

/** Kunci sessionStorage untuk pilihan tamu yang terlalu banyak untuk URL: /tamu/cetak?sel=1 */
export const SELECTION_KEY = "cetak-kartu-ids";

/** CSS lembar cetak (dipakai CetakClient dan uji cetak PDF). */
export const PRINT_CSS = `
@page { size: A4 portrait; margin: 0; }
.cetak-root { width: 100%; max-width: 100vw; min-width: 0; }
.cetak-pages { display: block; padding: 0 8px 32px; overflow-x: auto; }
/* Pratinjau di layar sempit: lembar diperkecil (--pratinjau diatur CetakClient); ukuran cetak tidak berubah. */
@media screen { .cetak-sheet { zoom: var(--pratinjau, 1); } }
.cetak-sheet {
  width: ${SHEET.pageW}mm; height: ${SHEET.pageH}mm; background: #fff; color: #000;
  box-shadow: 0 1px 6px rgba(0,0,0,.25); display: flex; align-items: center; justify-content: center;
  box-sizing: border-box; margin: 0 auto 24px;
}
.cetak-grid {
  display: grid;
  grid-template-columns: repeat(${SHEET.cols}, ${SHEET.cardW}mm);
  grid-auto-rows: ${SHEET.cardH}mm;
  /* tinggi tetap 4 baris supaya halaman terakhir tetap rata atas seperti halaman lain */
  height: ${SHEET.rows * SHEET.cardH}mm; align-content: start;
}
.cetak-card {
  display: block; width: ${SHEET.cardW}mm; height: ${SHEET.cardH}mm; box-sizing: border-box;
  /* garis potong: outline tidak memakan ruang; tepi bersama kartu bertumpuk jadi satu garis */
  outline: 0.25mm dashed #888; outline-offset: -0.125mm;
  object-fit: contain;
}
@media print {
  html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }
  body * { visibility: hidden; }
  .cetak-root, .cetak-root * { visibility: visible; }
  .cetak-root { position: absolute; left: 0; top: 0; }
  .cetak-pages { padding: 0; overflow: visible; }
  .cetak-sheet { zoom: 1; margin: 0; box-shadow: none; break-after: page; page-break-after: always; }
  .cetak-sheet:last-child { break-after: auto; page-break-after: auto; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;
