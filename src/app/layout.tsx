import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Sofia_Sans_Condensed } from "next/font/google";
import BottomNav from "@/components/nav/BottomNav";
import TopBar from "@/components/nav/TopBar";
import "./globals.css";

const body = Instrument_Sans({ variable: "--font-body", subsets: ["latin"] });
const display = Sofia_Sans_Condensed({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["700", "800"],
});

export const metadata: Metadata = {
  title: { default: "QR Check-in Tamu", template: "%s · QR Check-in Tamu" },
  description: "Check-in tamu undangan dengan QR code.",
  applicationName: "QR Check-in Tamu",
  appleWebApp: { capable: true, title: "Check-in", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ff4a1c",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${body.variable} ${display.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <TopBar />
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))]">
          {children}
        </main>
        <BottomNav />
      </body>
    </html>
  );
}
