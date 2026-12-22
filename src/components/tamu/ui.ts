// Kelas Tailwind bersama untuk komponen /tamu (tanpa mengubah globals.css milik M1).
const btn =
  "inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2 text-base font-semibold transition disabled:opacity-50";
export const ui = {
  primary: `${btn} bg-foreground text-background hover:opacity-90`,
  secondary: `${btn} border border-line bg-background text-foreground hover:bg-soft`,
  danger: `${btn} bg-red-600 text-white hover:bg-red-700`,
  dangerOutline: `${btn} border border-danger bg-background text-danger hover:bg-soft`,
  input:
    "block min-h-11 w-full rounded-xl border border-line bg-background px-3 py-2 text-base text-foreground placeholder:text-muted focus:border-foreground focus:outline-none focus:ring-1 focus:ring-foreground",
};
