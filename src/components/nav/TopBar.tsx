"use client";

import { usePathname } from "next/navigation";
import { isPublicPath } from "@/lib/routes";

/** Bilah atas tipis: nama aplikasi + tombol keluar. */
export default function TopBar() {
  const pathname = usePathname();
  if (isPublicPath(pathname)) return null;

  return (
    <header className="bg-accent text-white print:hidden">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top)]">
        <span className="font-display text-xl font-extrabold">Check-in Tamu</span>
        <form action="/auth/keluar" method="post">
          <button type="submit" className="min-h-11 px-2 text-sm font-semibold underline-offset-4 hover:underline">
            Keluar
          </button>
        </form>
      </div>
    </header>
  );
}
