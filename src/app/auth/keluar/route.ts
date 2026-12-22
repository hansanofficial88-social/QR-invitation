import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // Redirect relatif: request.url bisa berisi host bind (0.0.0.0) saat diakses dari HP di LAN.
  return new Response(null, { status: 303, headers: { Location: "/login" } });
}
