import type { Metadata } from "next";
import { redirect } from "next/navigation";
import PageShell from "@/components/PageShell";
import TamuClient from "@/components/tamu/TamuClient";
import { getStaff } from "@/lib/auth";

export const metadata: Metadata = { title: "Tamu" };

export default async function TamuPage() {
  const staff = await getStaff();
  if (!staff) redirect("/login?next=/tamu");
  return (
    <PageShell title="Tamu">
      <TamuClient isAdmin={staff.role === "admin"} />
    </PageShell>
  );
}
