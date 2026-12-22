import type { Metadata } from "next";
import { redirect } from "next/navigation";
import CetakClient from "@/components/qr/CetakClient";
import { getStaff } from "@/lib/auth";

export const metadata: Metadata = { title: "Cetak kartu QR" };

// Lembar cetak A4 (M3): 12 kartu per halaman dengan garis potong.
export default async function CetakPage() {
  const staff = await getStaff();
  if (!staff) redirect("/login?next=/tamu/cetak");
  return <CetakClient />;
}
