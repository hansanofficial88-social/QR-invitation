"use server";
// Simpan pengaturan acara (M5). RLS di database tetap jadi penjaga utama
// (tulis events hanya admin); cek peran di sini untuk pesan yang jelas.
import { revalidatePath } from "next/cache";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseSettings, type SettingsErrors } from "@/lib/pengaturan";

export type SaveState = { status: "idle" | "ok" | "error"; message?: string; errors?: SettingsErrors };

export async function saveSettings(_prev: SaveState, form: FormData): Promise<SaveState> {
  const staff = await getStaff();
  if (!staff) return { status: "error", message: "Sesi berakhir. Silakan login lagi." };
  if (staff.role !== "admin") return { status: "error", message: "Hanya admin yang bisa mengubah pengaturan acara." };

  const parsed = parseSettings(form);
  if (!parsed.ok) return { status: "error", message: "Periksa isian yang ditandai.", errors: parsed.errors };

  const sb = await createClient();
  // v1: satu instalasi = satu acara. Ubah acara pertama, atau buat kalau belum ada.
  const { data: existing, error: readErr } = await sb
    .from("events")
    .select("id")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (readErr) return { status: "error", message: `Gagal membaca acara: ${readErr.message}` };

  const { error } = existing
    ? await sb.from("events").update(parsed.value).eq("id", existing.id)
    : await sb.from("events").insert(parsed.value);
  if (error) return { status: "error", message: `Gagal menyimpan: ${error.message}` };

  // Nama acara dan teks kartu dipakai di halaman lain (kartu QR, rekap).
  revalidatePath("/", "layout");
  return { status: "ok", message: "Pengaturan tersimpan." };
}
