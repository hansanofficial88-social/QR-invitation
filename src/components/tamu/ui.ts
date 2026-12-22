// Kelas Tailwind bersama untuk komponen /tamu (tanpa mengubah globals.css milik M1).
const btn =
  "inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2 text-base font-semibold transition disabled:opacity-50";
export const ui = {
  primary: `${btn} bg-zinc-900 text-white hover:bg-zinc-700`,
  secondary: `${btn} border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50`,
  danger: `${btn} bg-red-600 text-white hover:bg-red-700`,
  dangerOutline: `${btn} border border-red-300 bg-white text-red-700 hover:bg-red-50`,
  input:
    "block min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none focus:ring-1 focus:ring-zinc-900",
};
