// Tautan "Bagikan ke WA" (M3). v1 hanya membuka wa.me dengan teks; tidak kirim otomatis.
import { eventName, eventSubline, paxTableLine, type CardEvent, type CardGuest } from "./format";

/**
 * Nomor untuk wa.me: hanya digit, berkode negara.
 * 0812… → 62812…, +62812… → 62812…, 62812… tetap. Nomor asing (+65…) dipertahankan.
 * Mengembalikan null bila kosong atau tidak masuk akal.
 */
export function waNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const raw = phone.trim();
  let d = raw.replace(/\D/g, "");
  if (!d) return null;
  if (raw.startsWith("+")) {
    // sudah berkode negara
  } else if (d.startsWith("0")) {
    d = "62" + d.replace(/^0+/, "");
  } else if (d.startsWith("8")) {
    d = "62" + d;
  }
  return d.length >= 10 && d.length <= 15 ? d : null;
}

export function waInviteText(g: CardGuest, ev: CardEvent): string {
  const sub = eventSubline(ev);
  return [
    `Halo ${g.name.trim()},`,
    "",
    `Dengan hormat, kami mengundang Anda ke *${eventName(ev)}*${sub ? ` (${sub})` : ""}.`,
    "",
    `Kode undangan: *${g.code}*`,
    paxTableLine(g),
    "",
    "Tunjukkan kartu QR undangan atau sebutkan kode ini kepada panitia di pintu masuk. Terima kasih.",
  ].join("\n");
}

/** https://wa.me/62812…?text=… ; tanpa nomor: https://wa.me/?text=… (pilih kontak di WA). */
export function waShareUrl(g: CardGuest, ev: CardEvent): string {
  const num = waNumber(g.phone);
  return `https://wa.me/${num ?? ""}?text=${encodeURIComponent(waInviteText(g, ev))}`;
}
