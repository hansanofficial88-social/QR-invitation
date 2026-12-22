#!/usr/bin/env node
// Cek tampilan M6 di layar HP kecil: lebar 360px, mode terang dan gelap.
// Hanya membuka halaman (GET); tidak menekan tombol dan tidak menulis data.
//
//   node --env-file=.env.local scripts/m6/cek-tampilan.mjs [http://localhost:3000] [folder-screenshot]
//
// Yang diperiksa di tiap halaman:
//   1. Tidak ada geser ke samping (elemen yang melewati lebar 360px).
//   2. Target sentuh (tombol, tautan, input) minimal 44x44 px (PRD 10).
//   3. Kontras teks minimal 4.5:1 (3:1 untuk teks besar), WCAG AA.
// Butuh Chrome/Edge terpasang. Login memakai akun CONTOH dari seed (kode OTP dibaca dari Mailpit lokal).
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServerClient } from "@supabase/ssr";

const BASE = process.argv[2] ?? "http://localhost:3000";
const OUT = process.argv[3] ?? join(tmpdir(), "cek-tampilan-m6");
const MAILPIT = "http://127.0.0.1:55424";
const WIDTH = 360;
const HEIGHT = 780;
const PAGES = ["/login", "/scan", "/tamu", "/", "/pengaturan", "/tamu/cetak"];
const ACCOUNTS = { admin: "admin@contoh.test", panitia: "panitia@contoh.test" };

if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+/.test(BASE)) throw new Error("Hanya untuk server lokal.");
mkdirSync(OUT, { recursive: true });

// ---- login OTP (sama seperti scripts/cek-login-m1.mjs) ---------------------
async function login(email) {
  const jar = new Map();
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const since = Date.now();
  const r = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
  if (r.error) throw new Error(`signInWithOtp ${email}: ${r.error.message}`);
  let code;
  for (let i = 0; i < 30 && !code; i++) {
    await new Promise((res) => setTimeout(res, 500));
    const list = await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent("to:" + email)}&limit=1`)).json();
    const msg = list.messages?.[0];
    if (!msg || new Date(msg.Created).getTime() < since - 2000) continue;
    const full = await (await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`)).json();
    code = /\b(\d{6})\b/.exec(full.Text ?? full.HTML ?? "")?.[1];
  }
  if (!code) throw new Error(`kode OTP ${email} tidak ditemukan di Mailpit`);
  const v = await sb.auth.verifyOtp({ email, token: code, type: "email" });
  if (v.error) throw new Error(`verifyOtp ${email}: ${v.error.message}`);
  return [...jar].map(([name, value]) => ({ name, value, url: BASE }));
}

// ---- Chrome headless lewat DevTools Protocol --------------------------------
function findChrome() {
  const c = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  const p = c.find(existsSync);
  if (!p) throw new Error("Chrome/Edge tidak ditemukan. Set CHROME_PATH.");
  return p;
}

async function launch() {
  const profile = mkdtempSync(join(tmpdir(), "m6-chrome-"));
  const port = 9300 + Math.floor(Math.random() * 500);
  const proc = spawn(findChrome(), [
    "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio",
    "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "about:blank",
  ], { stdio: "ignore" });
  let ws;
  for (let i = 0; i < 40 && !ws; i++) {
    await new Promise((r) => setTimeout(r, 250));
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) ws = page.webSocketDebuggerUrl;
    } catch {
      /* belum siap */
    }
  }
  if (!ws) throw new Error("Chrome headless tidak bisa dihubungi.");
  const sock = new WebSocket(ws);
  await new Promise((res, rej) => ((sock.onopen = res), (sock.onerror = rej)));
  let id = 0;
  const pending = new Map();
  const listeners = [];
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message));
      else res(m.result);
    } else if (m.method) listeners.forEach((l) => l(m));
  };
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const i = ++id;
      pending.set(i, { res, rej });
      sock.send(JSON.stringify({ id: i, method, params }));
    });
  const once = (method) => new Promise((res) => listeners.push((m) => m.method === method && res(m.params)));
  const close = () => {
    try { sock.close(); } catch { /* */ }
    proc.kill();
    setTimeout(() => { try { rmSync(profile, { recursive: true, force: true }); } catch { /* */ } }, 1500);
  };
  return { send, once, close };
}

// ---- audit di dalam halaman --------------------------------------------------
const AUDIT = `(() => {
  const W = innerWidth;
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && +s.opacity > 0; };
  const name = (el) => { const t = (el.getAttribute("aria-label") || el.innerText || el.value || el.placeholder || "").trim().replace(/\\s+/g, " ").slice(0, 40);
    return t || el.outerHTML.replace(/\\s+/g, " ").slice(0, 90); };
  // 1. geser ke samping: hanya kalau halaman benar-benar bisa digeser. Elemen yang
  // melewati tepi tapi terpotong (overflow hidden, zoom) tidak terlihat oleh pengguna.
  const overflow = [];
  if (document.documentElement.scrollWidth > W + 1) for (const el of document.body.querySelectorAll("*")) {
    if (!vis(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > W + 1 && !el.closest("[data-scroll-x], .overflow-x-auto, .overflow-auto, table")) {
      overflow.push(el.tagName.toLowerCase() + " " + name(el) + " (kanan " + Math.round(r.right) + "px)");
    }
  }
  // 2. target sentuh
  const small = [];
  const sel = "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], label:has(input[type=file]), label:has(input[type=checkbox])";
  for (const el of document.querySelectorAll(sel)) {
    if (!vis(el)) continue;
    if (el.matches("input[type=checkbox], input[type=radio]") && el.closest("label")) continue; // labelnya yang diukur
    if (el.matches("input.sr-only, .sr-only")) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 43.5 || r.width < 43.5) small.push(name(el) + " " + Math.round(r.width) + "x" + Math.round(r.height));
  }
  // 3. kontras
  // Warna apa pun (rgb, oklch, color-mix) diubah ke sRGB lewat canvas 1x1.
  const cv = document.createElement("canvas"); cv.width = cv.height = 1;
  const cx = cv.getContext("2d", { willReadFrequently: true }); const memo = new Map();
  const parse = (c) => { if (!c || c === "transparent") return null; if (memo.has(c)) return memo.get(c);
    cx.clearRect(0, 0, 1, 1); cx.fillStyle = "#000"; cx.fillStyle = c; cx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = cx.getImageData(0, 0, 1, 1).data; const v = { r, g, b, a: a / 255 }; memo.set(c, v); return v; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const bgOf = (el) => { const stack = []; for (let n = el; n; n = n.parentElement) { const s = getComputedStyle(n);
      if (s.backgroundImage && s.backgroundImage !== "none") return null; // gambar/gradien: lewati
      const c = parse(s.backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } }
    let base = { r: 255, g: 255, b: 255, a: 1 }; for (let i = stack.length - 1; i >= 0; i--) base = blend(stack[i], base); return base; };
  const low = []; const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const t = walker.currentNode; const el = t.parentElement; if (!el || !t.textContent.trim() || !vis(el)) continue;
    if (el.closest(".sr-only, [aria-hidden=true], video, svg")) continue;
    const s = getComputedStyle(el); const fg = parse(s.color); const bg = bgOf(el); if (!fg || !bg) continue;
    if (el.closest(":disabled, [aria-disabled=true]")) continue; // teks tombol nonaktif dikecualikan WCAG
    const fgc = blend(fg, bg);
    const L1 = lum(fgc), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const px = parseFloat(s.fontSize), bold = +s.fontWeight >= 700; const large = px >= 24 || (bold && px >= 18.66);
    const need = large ? 3 : 4.5;
    if (ratio < need) { const k = t.textContent.trim().slice(0, 30) + "|" + ratio.toFixed(2); if (!seen.has(k)) { seen.add(k);
      low.push('"' + t.textContent.trim().slice(0, 30) + '" ' + ratio.toFixed(2) + ":1 (butuh " + need + ", " + px + "px)"); } }
  }
  return { url: location.pathname, scrollWidth: document.documentElement.scrollWidth, overflow: overflow.slice(0, 8), small, low };
})()`;

// ---- jalankan -----------------------------------------------------------------
const results = [];
const cookies = { admin: await login(ACCOUNTS.admin), panitia: await login(ACCOUNTS.panitia) };
const chrome = await launch();
try {
  const { send, once } = chrome;
  await send("Page.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 2, mobile: true });
  await send("Emulation.setUserAgentOverride", {
    userAgent: "Mozilla/5.0 (Linux; Android 14; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
  });
  for (const role of ["admin", "panitia"]) {
    for (const scheme of ["light", "dark"]) {
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
      for (const path of PAGES) {
        if (path === "/login" && role === "panitia") continue;
        await send("Network.clearBrowserCookies");
        if (path !== "/login") await send("Network.setCookies", { cookies: cookies[role] });
        const loaded = once("Page.loadEventFired");
        await send("Page.navigate", { url: BASE + path });
        await Promise.race([loaded, new Promise((r) => setTimeout(r, 30000))]);
        await new Promise((r) => setTimeout(r, 3000)); // data Supabase + realtime
        const { result } = await send("Runtime.evaluate", { expression: AUDIT, returnByValue: true });
        const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
        const file = join(OUT, `${role}-${scheme}${path.replace(/\//g, "_") || "_root"}.png`);
        writeFileSync(file, Buffer.from(shot.data, "base64"));
        results.push({ role, scheme, path, ...result.value, file });
      }
    }
  }
} finally {
  chrome.close();
}

// ---- laporan ------------------------------------------------------------------
let problems = 0;
for (const r of results) {
  const bad = r.url !== r.path && !(r.path === "/" && r.url === "/");
  const issues = r.overflow.length + r.small.length + r.low.length + (bad ? 1 : 0);
  problems += issues;
  console.log(`${issues ? "✗" : "✓"} ${r.role.padEnd(7)} ${r.scheme.padEnd(5)} ${r.path.padEnd(12)} lebar ${r.scrollWidth}px`);
  if (bad) console.log(`    dialihkan ke ${r.url}`);
  for (const o of r.overflow) console.log(`    geser samping: ${o}`);
  for (const s of r.small) console.log(`    target < 44px: ${s}`);
  for (const l of r.low) console.log(`    kontras: ${l}`);
}
console.log(`\nScreenshot: ${OUT}`);
console.log(problems ? `\n${problems} temuan.` : "\nSemua halaman lolos di 360px.");
process.exit(problems ? 1 : 0);
