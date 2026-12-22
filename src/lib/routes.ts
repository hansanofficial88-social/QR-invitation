/** Route yang boleh dibuka tanpa login. */
export function isPublicPath(pathname: string): boolean {
  return pathname === "/login" || pathname.startsWith("/auth/");
}

/** Tujuan setelah login: hanya path internal, bukan URL luar. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return "/scan";
  }
  if (isPublicPath(next.split("?")[0])) return "/scan";
  return next;
}

export type NavItem = { href: string; label: string; match: (pathname: string) => boolean };

export const NAV_ITEMS: NavItem[] = [
  { href: "/scan", label: "Scan", match: (p) => p === "/scan" || p.startsWith("/scan/") },
  { href: "/tamu", label: "Tamu", match: (p) => p === "/tamu" || p.startsWith("/tamu/") },
  { href: "/", label: "Rekap", match: (p) => p === "/" },
  {
    href: "/pengaturan",
    label: "Pengaturan",
    match: (p) => p === "/pengaturan" || p.startsWith("/pengaturan/"),
  },
];
