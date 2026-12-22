"use client";
// Tombol per tamu (M3): unduh kartu QR PNG dan bagikan ke WA.
// Dipasang M2 di /tamu: <KartuQrActions guest={row} event={event} />
import { useState } from "react";
import { downloadCard } from "@/lib/qr/browser";
import type { CardEvent, CardGuest } from "@/lib/qr/format";
import { waNumber, waShareUrl } from "@/lib/qr/wa";

type Props = {
  guest: CardGuest;
  event: CardEvent;
  className?: string;
};

const btn =
  "inline-flex min-h-11 items-center justify-center gap-1 rounded-lg border-2 px-3 text-sm font-semibold " +
  "focus-visible:outline-3 focus-visible:outline-offset-2 disabled:opacity-50";

export default function KartuQrActions({ guest, event, className = "" }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasPhone = waNumber(guest.phone) !== null;

  async function onDownload() {
    setBusy(true);
    setError(null);
    try {
      await downloadCard(guest, event);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal membuat kartu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <button
        type="button"
        onClick={onDownload}
        disabled={busy}
        className={`${btn} border-current`}
        aria-label={`Unduh kartu QR ${guest.name}`}
      >
        {busy ? "Membuat…" : "Unduh kartu"}
      </button>
      <a
        href={waShareUrl(guest, event)}
        target="_blank"
        rel="noopener noreferrer"
        className={`${btn} border-[#0f7a35] bg-[#0f7a35] text-white`}
        aria-label={`Bagikan undangan ${guest.name} ke WhatsApp`}
        title={hasPhone ? "Buka WhatsApp ke nomor tamu" : "Tamu tanpa nomor WA: pilih kontak di WhatsApp"}
      >
        Bagikan ke WA
      </a>
      {error && (
        <p role="alert" className="w-full text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
