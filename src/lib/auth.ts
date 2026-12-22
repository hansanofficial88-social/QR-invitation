import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type StaffRole = "admin" | "panitia";
export type Staff = { userId: string; email: string; role: StaffRole; displayName: string | null };

/** Panitia yang sedang login, atau null kalau belum login / bukan panitia. */
export const getStaff = cache(async (): Promise<Staff | null> => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("staff")
    .select("role, display_name")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data) return null;
  return {
    userId: user.id,
    email: user.email ?? "",
    role: data.role as StaffRole,
    displayName: data.display_name,
  };
});
