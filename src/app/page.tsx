import type { Metadata } from "next";
import PageShell from "@/components/PageShell";
import RekapDashboard from "@/components/rekap/RekapDashboard";

export const metadata: Metadata = { title: "Rekap" };

// Dashboard rekap (M5). Data diambil di client supaya bisa berlangganan
// Supabase Realtime dan diperbarui langsung di semua perangkat. Gating login
// ditangani src/proxy.ts; RLS memastikan hanya staff yang bisa membaca.
export default function RekapPage() {
  return (
    <PageShell title="Rekap">
      <RekapDashboard />
    </PageShell>
  );
}
