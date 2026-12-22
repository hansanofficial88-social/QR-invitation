"use client";
// Pratinjau kartu QR di /pengaturan memakai renderer yang sama dengan kartu
// unduhan dan lembar cetak (M3), jadi yang terlihat di sini = hasil sebenarnya.
import { useEffect, useRef } from "react";
import { cardHeight, drawCard, type CardCtx } from "@/lib/qr/card";
import type { CardEvent, CardGuest } from "@/lib/qr/format";

const WIDTH = 480; // resolusi canvas; ditampilkan lebih kecil lewat CSS

// DATA CONTOH untuk pratinjau, bukan tamu asli. Kode valid tapi tidak ada di database.
const SAMPLE_GUEST: CardGuest = {
  code: "CNTH23",
  name: "Nama Tamu (contoh)",
  pax: 8,
  table_count: 2,
  table_labels: ["A3", "A4"],
};

export default function CardPreview({ event }: { event: CardEvent }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    // Gambar ulang setelah jeda singkat supaya mengetik tetap ringan di HP.
    const t = setTimeout(() => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawCard(ctx as unknown as CardCtx, WIDTH, SAMPLE_GUEST, event);
    }, 150);
    return () => clearTimeout(t);
  }, [event]);

  return (
    <canvas
      ref={ref}
      width={WIDTH}
      height={cardHeight(WIDTH)}
      role="img"
      aria-label="Pratinjau kartu QR dengan tamu contoh"
      className="mx-auto block w-56 rounded-2xl border border-zinc-200 shadow-sm"
    />
  );
}
