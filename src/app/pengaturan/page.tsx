import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import PageShell from "@/components/PageShell";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import PengaturanForm from "./PengaturanForm";

export const metadata: Metadata = { title: "Pengaturan" };

// cacheComponents aktif: bagian yang membaca cookie/sesi harus di dalam <Suspense>.
export default function PengaturanPage() {
  return (
    <PageShell title="Pengaturan">
      <Suspense fallback={<p className="text-zinc-600 dark:text-zinc-400" role="status">Memuat pengaturan…</p>}>
        <PengaturanContent />
      </Suspense>
    </PageShell>
  );
}

async function PengaturanContent() {
  const staff = await getStaff();
  if (!staff) redirect("/login?next=/pengaturan");

  const sb = await createClient();
  const { data: event, error } = await sb
    .from("events")
    .select("name,event_date,venue,card_text")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  return (
    <>
      {error && (
        <p className="mb-4 rounded-xl bg-red-100 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100" role="alert">
          Gagal memuat acara: {error.message}
        </p>
      )}
      <PengaturanForm
        initial={{
          name: event?.name ?? "",
          event_date: event?.event_date ?? null,
          venue: event?.venue ?? null,
          card_text: event?.card_text ?? null,
        }}
        isNew={!event}
        canEdit={staff.role === "admin"}
      />
      <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400">
        Masuk sebagai {staff.email ?? "panitia"} ({staff.role}).
      </p>
    </>
  );
}
