import type { Metadata } from "next";
import { redirect } from "next/navigation";
import PageShell from "@/components/PageShell";
import RekapDashboard from "@/components/rekap/RekapDashboard";
import { getStaff } from "@/lib/auth";

export const metadata: Metadata = { title: "Rekap" };

// Dashboard rekap (M5). Data diambil di client supaya bisa berlangganan
// Supabase Realtime dan diperbarui langsung di semua perangkat.
// Proxy hanya memastikan login; di sini dipastikan user terdaftar sebagai
// panitia (sama seperti /tamu), supaya bukan-panitia tidak melihat rekap kosong
// yang menyesatkan. RLS tetap penjaga utama.
export default async function RekapPage() {
  const staff = await getStaff();
  if (!staff) redirect("/login?next=/");
  return (
    <PageShell title="Rekap">
      <RekapDashboard />
    </PageShell>
  );
}
