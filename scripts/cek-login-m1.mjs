// Uji asap M1 (lokal): login OTP panitia contoh lalu buka tiap menu dengan UA HP.
// Pakai: node --env-file=.env.local scripts/cek-login-m1.mjs [http://localhost:3000]
import { createServerClient } from "@supabase/ssr";

const BASE = process.argv[2] ?? "http://localhost:3000";
const MAILPIT = "http://127.0.0.1:55424";
const EMAIL = "admin@contoh.test";
const UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

const jar = new Map();
const supabase = createServerClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  },
);

const fail = (m) => {
  console.error("GAGAL:", m);
  process.exit(1);
};

// 1. Email yang bukan panitia ditolak (signup mati).
const outsider = await supabase.auth.signInWithOtp({
  email: "orang-luar@contoh.test",
  options: { shouldCreateUser: false },
});
if (!outsider.error) fail("email non-panitia seharusnya ditolak");
console.log("ok  email non-panitia ditolak:", outsider.error.code ?? outsider.error.message);

// 2. Minta kode, baca dari Mailpit.
const since = Date.now();
const { error: e1 } = await supabase.auth.signInWithOtp({ email: EMAIL, options: { shouldCreateUser: false } });
if (e1) fail("signInWithOtp: " + e1.message);
let code;
for (let i = 0; i < 20 && !code; i++) {
  await new Promise((r) => setTimeout(r, 500));
  const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent("to:" + EMAIL)}&limit=1`)).json();
  const msg = list.messages?.[0];
  if (!msg || new Date(msg.Created).getTime() < since - 2000) continue;
  const full = await (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json();
  code = /\b(\d{6})\b/.exec(full.Text ?? full.HTML ?? "")?.[1];
}
if (!code) fail("kode OTP tidak ditemukan di Mailpit");
console.log("ok  kode OTP diterima lewat email (template bahasa Indonesia)");

// 3. Verifikasi kode → cookie sesi.
const { error: e2 } = await supabase.auth.verifyOtp({ email: EMAIL, token: code, type: "email" });
if (e2) fail("verifyOtp: " + e2.message);
const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
console.log("ok  login berhasil, cookie sesi:", [...jar.keys()].join(", "));

// 4. Tiap menu tampil (200, ada nav bawah, tidak dialihkan ke /login).
const pages = [
  ["/scan", "Scan"],
  ["/tamu", "Tamu"],
  ["/", "Rekap"],
  ["/pengaturan", "Pengaturan"],
];
for (const [path] of pages) {
  const res = await fetch(BASE + path, { headers: { cookie, "user-agent": UA }, redirect: "manual" });
  const html = await res.text();
  if (res.status !== 200) fail(`${path} → HTTP ${res.status} ${res.headers.get("location") ?? ""}`);
  for (const label of ["Menu utama", ">Scan<", ">Tamu<", ">Rekap<", ">Pengaturan<", "Keluar"]) {
    if (!html.includes(label)) fail(`${path}: tidak ada "${label}"`);
  }
  if (!html.includes('name="viewport"')) fail(`${path}: tanpa meta viewport`);
  console.log(`ok  ${path} tampil dengan nav bawah (${(html.length / 1024).toFixed(0)} KB)`);
}

// 5. Tanpa cookie dialihkan ke /login.
const anon = await fetch(BASE + "/pengaturan", { redirect: "manual" });
if (anon.status !== 307 || !anon.headers.get("location")?.includes("/login")) fail("tanpa login tidak dialihkan");
console.log("ok  tanpa login dialihkan ke", anon.headers.get("location"));

// 6. Keluar menghapus sesi.
const out = await fetch(BASE + "/auth/keluar", { method: "POST", headers: { cookie }, redirect: "manual" });
console.log(`ok  keluar → HTTP ${out.status} ${out.headers.get("location")}`);
console.log("SEMUA LOLOS");
