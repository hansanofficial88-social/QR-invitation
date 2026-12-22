import type { MetadataRoute } from "next";

// PWA: supaya panitia bisa "Add to Home Screen" dan membuka /scan seperti aplikasi.
// Ikon dibuat ulang dengan: node scripts/pwa/buat-ikon.mjs
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "QR Check-in Tamu",
    short_name: "Check-in",
    description: "Scan QR undangan dan rekap kehadiran tamu.",
    id: "/",
    start_url: "/scan",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0f172a",
    theme_color: "#cc3a10",
    lang: "id",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Scan QR", url: "/scan" },
      { name: "Rekap", url: "/" },
    ],
  };
}
