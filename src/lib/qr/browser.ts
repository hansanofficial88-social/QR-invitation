// Helper kartu QR khusus browser (M3).
import { CARD_PNG_WIDTH, cardHeight, drawCard, type CardCtx } from "./card";
import { cardFileName, type CardEvent, type CardGuest } from "./format";

/** Render kartu ke PNG Blob. */
export async function renderCardPng(
  guest: CardGuest,
  event: CardEvent,
  width = CARD_PNG_WIDTH,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = cardHeight(width);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak tersedia di browser ini.");
  drawCard(ctx as unknown as CardCtx, width, guest, event);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Gagal membuat PNG."))), "image/png"),
  );
}

/** Unduh kartu sebagai PNG 1200×1600. */
export async function downloadCard(guest: CardGuest, event: CardEvent): Promise<void> {
  const blob = await renderCardPng(guest, event);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = cardFileName(guest);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
