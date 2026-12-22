#!/usr/bin/env node
// Simulasi gladi M6: 30 check-in berturut-turut dari 2 "perangkat" panitia.
//
//   npm run gladi                 (atau: node scripts/gladi/simulasi.mjs)
//   node scripts/gladi/simulasi.mjs --simpan   -> data gladi tidak dihapus di akhir
//
// Jalur yang dipakai sama dengan HP panitia di pintu:
//   login kode OTP email -> lookup_code -> stepper pax -> check_in (dengan request_id)
// lewat API Supabase (PostgREST + RLS), bukan koneksi SQL langsung.
//
// HANYA untuk Supabase LOKAL (`npx supabase start`). Script menolak URL selain
// 127.0.0.1/localhost. Semua data yang dibuat bertanda "[CONTOH GLADI]" dan
// dihapus lagi di akhir.
//
// Lolos kalau: tidak ada galat tak terduga, angka pax per tamu persis sesuai
// rencana, tidak ada check-in dobel (termasuk saat kirim ulang dan scan
// bersamaan), dan kedua perangkat melihat rekap yang sama.
import { execSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

// Kode aplikasi memakai alias "@/..." (tsconfig). Petakan ke src/... supaya Node
// bisa memuat logika /scan dan rekap yang sama persis dengan yang dipakai HP.
const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith("@/")) {
      const base = SRC + specifier.slice(2);
      const file = [".ts", ".tsx", "/index.ts"].map((ext) => base + ext).find(existsSync);
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { classify, createDeduper, defaultPax, errorCode } = await import("../../src/lib/scan/logic.ts");
const { computeTotals } = await import("../../src/lib/rekap.ts");

const KEEP = process.argv.includes("--simpan");
const TAG = "[CONTOH GLADI]";
const TARGET_MS = 5000; // PRD 3: scan sampai konfirmasi < 5 detik
const opts = { auth: { persistSession: false, autoRefreshToken: false } };

// ---------------------------------------------------------------------------
function localEnv() {
  // Urutan: env shell → .env.local (dibuat saat setup lokal) → `npx supabase status`.
  try {
    process.loadEnvFile(new URL("../../.env.local", import.meta.url));
  } catch {
    /* .env.local tidak wajib */
  }
  let url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  let anon = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) {
    let out = "";
    try {
      out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    } catch {
      /* ditangani di bawah */
    }
    const env = Object.fromEntries(
      out.split(/\r?\n/).map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]),
    );
    url ??= env.API_URL;
    anon ??= env.ANON_KEY;
    service ??= env.SERVICE_ROLE_KEY;
  }
  if (!url || !anon || !service) throw new Error("Supabase lokal tidak ditemukan. Jalankan `npx supabase start` dulu.");
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+/.test(url)) {
    throw new Error(`Menolak menjalankan gladi di ${url}. Script ini hanya untuk Supabase lokal.`);
  }
  return { url, anon, service };
}

const env = localEnv();
const svc = createClient(env.url, env.service, opts);

const created = { users: [], guests: [], event: null };
const problems = [];
const log = (s) => console.log(s);
const fail = (s) => {
  problems.push(s);
  console.log(`  ✗ ${s}`);
};

/** Satu HP panitia: login lewat kode OTP email, sama seperti halaman /login. */
async function device(name) {
  const email = `gladi-${name.toLowerCase()}-${randomUUID().slice(0, 8)}@contoh.test`;
  const u = await svc.auth.admin.createUser({ email, email_confirm: true });
  if (u.error) throw u.error;
  created.users.push(u.data.user.id);
  const st = await svc.from("staff").insert({ user_id: u.data.user.id, role: "panitia", display_name: `${TAG} ${name}` });
  if (st.error) throw st.error;

  // Ambil kode OTP dari admin API (di HP asli kode ini dibaca dari email).
  const link = await svc.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error) throw link.error;
  const client = createClient(env.url, env.anon, opts);
  const v = await client.auth.verifyOtp({ email, token: link.data.properties.email_otp, type: "email" });
  if (v.error) throw v.error;
  return { name, client, dedupe: createDeduper(), times: [] };
}

async function lookup(dev, code) {
  const { data, error } = await dev.client.rpc("lookup_code", { p_code: code });
  if (error) throw error;
  return data;
}

async function checkIn(dev, code, pax, requestId = randomUUID()) {
  const { data, error } = await dev.client.rpc("check_in", { p_code: code, p_pax: pax, p_request_id: requestId });
  if (error) throw error;
  return data;
}

/**
 * Alur satu tamu di pintu: kamera menangkap QR beberapa frame (harus diproses
 * sekali saja), lookup, stepper bawaan = sisa pax (atau jumlah yang ditentukan
 * untuk rombongan bertahap), lalu Konfirmasi hadir.
 */
async function scanAndConfirm(dev, qrText, paxOverride) {
  const t0 = performance.now();
  const frames = [0, 120, 260].map((ms) => dev.dedupe.accept(qrText, t0 + ms));
  if (frames.filter(Boolean).length !== 1) fail(`${dev.name}: QR yang sama diproses ${frames.filter(Boolean).length}x dalam 4 detik`);
  const g = await lookup(dev, qrText);
  const tLookup = performance.now();
  const state = classify(g);
  if (state === "unknown" || state === "full") return { state, guest: g };
  const pax = paxOverride ?? defaultPax(g);
  const requestId = randomUUID();
  const row = await checkIn(dev, qrText, pax, requestId);
  const ms = performance.now() - t0;
  dev.times.push(ms);
  const detail = `lookup ${Math.round(tLookup - t0)} + check_in ${Math.round(performance.now() - tLookup)}`;
  return { state, guest: g, row, requestId, pax, ms, detail };
}

// ---------------------------------------------------------------------------
async function setup() {
  const ev = await svc.from("events").select("id").order("created_at").limit(1).maybeSingle();
  if (ev.error) throw ev.error;
  let eventId = ev.data?.id;
  if (!eventId) {
    const ins = await svc.from("events").insert({ name: `${TAG} Acara` }).select("id").single();
    if (ins.error) throw ins.error;
    eventId = ins.data.id;
    created.event = eventId;
  }
  // 21 reservasi contoh: 15 perorangan/kecil + 6 rombongan 4 pax yang datang bertahap.
  const rows = [];
  for (let i = 1; i <= 15; i++) {
    rows.push({ event_id: eventId, name: `${TAG} Tamu ${String(i).padStart(2, "0")}`, pax: (i % 3) + 1,
      table_count: 1, table_labels: [`G${i}`], category: "Umum", note: "DATA CONTOH GLADI" });
  }
  for (let i = 1; i <= 6; i++) {
    rows.push({ event_id: eventId, name: `${TAG} Rombongan ${i}`, pax: 4,
      table_count: 1, table_labels: [`R${i}`], category: "Mitra", note: "DATA CONTOH GLADI" });
  }
  const ins = await svc.from("guests").insert(rows).select("id, code, name, pax");
  if (ins.error) throw ins.error;
  created.guests.push(...ins.data.map((g) => g.id));
  return { guests: ins.data, eventId };
}

async function cleanup() {
  if (KEEP) {
    log(`\nData gladi disimpan (--simpan). Hapus nanti: tamu bernama "${TAG} ..." dan staff "${TAG} ...".`);
    return;
  }
  if (created.guests.length) await svc.from("guests").delete().in("id", created.guests);
  if (created.event) await svc.from("events").delete().eq("id", created.event);
  for (const id of created.users) await svc.auth.admin.deleteUser(id); // staff ikut terhapus (cascade)
}

// ---------------------------------------------------------------------------
async function main() {
  log(`Gladi check-in di ${env.url} (lokal)\n`);
  const { guests, eventId } = await setup();
  const [A, B] = [await device("HP-1"), await device("HP-2")];
  const devs = [A, B];
  const expected = new Map(guests.map((g) => [g.id, 0])); // pax hadir yang seharusnya
  const qr = (g) => `CHK:${g.code}`; // isi QR persis seperti di kartu
  let n = 0;
  const step = (label) => log(`${String(++n).padStart(2, " ")}. ${label}`);

  const singles = guests.slice(0, 15);
  const groups = guests.slice(15);

  // 1-15: tamu perorangan/kecil, HP bergantian. Stepper bawaan = sisa pax.
  for (const [i, g] of singles.entries()) {
    const dev = devs[i % 2];
    const r = await scanAndConfirm(dev, qr(g));
    if (r.state !== "valid") fail(`${g.name}: status awal ${r.state}, seharusnya valid`);
    expected.set(g.id, expected.get(g.id) + r.pax);
    step(`${dev.name} ${g.code} ${g.name} · ${r.pax} pax · ${Math.round(r.ms)} ms${r.ms > 1000 ? ` (${r.detail})` : ""}`);

    // Tiap tamu ke-5: jaringan putus lalu HP mengirim ulang permintaan yang sama.
    if (i % 5 === 4) {
      const again = await checkIn(dev, g.code, r.pax, r.requestId);
      if (again.id !== r.row.id) fail(`${g.name}: kirim ulang request_id tercatat sebagai check-in baru`);
      else log(`    kirim ulang request yang sama -> baris yang sama, tidak dobel ✓`);
    }
  }

  // 16-27: 6 rombongan 4 pax datang dalam 2 gelombang, gelombang kedua di HP lain.
  for (const [i, g] of groups.entries()) {
    const first = devs[i % 2], second = devs[(i + 1) % 2];
    const r1 = await scanAndConfirm(first, qr(g), 2);
    expected.set(g.id, expected.get(g.id) + 2);
    step(`${first.name} ${g.code} ${g.name} · gelombang 1: 2 dari 4 pax · ${Math.round(r1.ms)} ms${r1.ms > 1000 ? ` (${r1.detail})` : ""}`);
    const r2 = await scanAndConfirm(second, qr(g));
    if (r2.state !== "partial") fail(`${g.name}: gelombang 2 terbaca ${r2.state}, seharusnya partial`);
    if (r2.pax !== 2) fail(`${g.name}: stepper gelombang 2 = ${r2.pax}, seharusnya sisa 2`);
    expected.set(g.id, expected.get(g.id) + r2.pax);
    step(`${second.name} ${g.code} ${g.name} · gelombang 2: sisa ${r2.pax} pax · ${Math.round(r2.ms)} ms${r2.ms > 1000 ? ` (${r2.detail})` : ""}`);
  }

  // Jatah habis: HP-1 memindai rombongan yang sudah lengkap -> layar "jatah habis", tidak dicatat.
  {
    const g = groups[0];
    A.dedupe.reset();
    const r = await scanAndConfirm(A, qr(g));
    if (r.state !== "full") fail(`${g.name}: scan ulang terbaca ${r.state}, seharusnya full`);
    else log(`    ${A.name} scan ulang ${g.code} -> "jatah habis", tidak dicatat ✓`);
    try {
      await checkIn(A, g.code, 1);
      fail(`${g.name}: check-in melebihi jatah diterima tanpa konfirmasi admin`);
    } catch (e) {
      if (errorCode(e.message) !== "MELEBIHI_JATAH") throw e;
      log(`    paksa 1 pax lagi tanpa admin -> ditolak MELEBIHI_JATAH ✓`);
    }
  }

  // Kode tidak dikenal -> tawaran walk-in.
  {
    const r = await lookup(B, "CHK:ZZZZ99");
    if (classify(r) !== "unknown") fail("kode ZZZZ99 seharusnya tidak dikenal");
    else log(`    ${B.name} scan CHK:ZZZZ99 -> "kode tidak dikenal" ✓`);
  }

  // 28-29: dua walk-in, satu per HP.
  for (const [i, dev] of devs.entries()) {
    const pax = i + 2;
    const t0 = performance.now();
    const { data, error } = await dev.client.rpc("walk_in", {
      p_name: `${TAG} Walk-in ${i + 1}`, p_pax: pax, p_tables: null, p_request_id: randomUUID(),
    });
    if (error) throw error;
    created.guests.push(data.guest.id);
    expected.set(data.guest.id, pax);
    step(`${dev.name} walk-in ${data.guest.code} · ${pax} pax · ${Math.round(performance.now() - t0)} ms`);
  }

  // Salah tekan lalu dibatalkan (tidak dihitung), kemudian diulang dengan benar = check-in ke-30.
  {
    const extra = await svc.from("guests").insert({ event_id: eventId,
      name: `${TAG} Tamu Bersamaan`, pax: 3, table_count: 1, table_labels: ["X1"], note: "DATA CONTOH GLADI" }).select("id, code, name, pax").single();
    if (extra.error) throw extra.error;
    const g = extra.data;
    created.guests.push(g.id);
    expected.set(g.id, 0);

    // Kedua HP memindai QR yang sama di detik yang sama, masing-masing konfirmasi 3 pax.
    const both = await Promise.allSettled([checkIn(A, g.code, 3), checkIn(B, g.code, 3)]);
    const ok = both.filter((r) => r.status === "fulfilled");
    const rej = both.filter((r) => r.status === "rejected");
    if (ok.length !== 1 || rej.length !== 1 || errorCode(rej[0].reason.message) !== "MELEBIHI_JATAH") {
      fail(`scan bersamaan: ${ok.length} berhasil, ${rej.length} ditolak (seharusnya 1 dan 1)`);
    }
    const winner = ok[0]?.value;

    // Ternyata salah tekan: batalkan, lalu catat ulang dengan jumlah yang benar.
    const v = await A.client.rpc("void_checkin", { p_checkin_id: winner.id });
    if (v.error) throw v.error;
    log(`    ${g.code} dipindai 2 HP bersamaan -> 1 tercatat, 1 ditolak; lalu dibatalkan (salah tekan) ✓`);
    const r = await scanAndConfirm(B, qr(g));
    if (r.state !== "valid") fail(`${g.name}: setelah dibatalkan terbaca ${r.state}, seharusnya valid lagi`);
    expected.set(g.id, r.pax);
    step(`${B.name} ${g.code} ${g.name} · ${r.pax} pax (setelah batal) · ${Math.round(r.ms)} ms${r.ms > 1000 ? ` (${r.detail})` : ""}`);
  }

  // ---- Pemeriksaan akhir ----------------------------------------------------
  log("\nPemeriksaan:");
  const ids = [...expected.keys()];
  const active = await svc.from("checkins").select("id, guest_id, pax_in, request_id, is_over_quota").in("guest_id", ids).is("voided_at", null);
  if (active.error) throw active.error;
  const count = active.data.length;
  if (count !== 30) fail(`check-in aktif = ${count}, seharusnya 30`);
  else log("  ✓ tepat 30 check-in aktif");

  const reqs = active.data.map((c) => c.request_id).filter(Boolean);
  if (new Set(reqs).size !== reqs.length) fail("ada request_id dobel");
  if (active.data.some((c) => c.is_over_quota)) fail("ada check-in bertanda kelebihan pax padahal tidak ada konfirmasi admin");
  else log("  ✓ tidak ada request dobel dan tidak ada kelebihan pax");

  const views = await Promise.all(devs.map((d) => d.client.from("guest_status").select("*").in("id", ids)));
  for (const v of views) if (v.error) throw v.error;
  let mismatch = 0;
  for (const row of views[0].data) {
    if (row.pax_in !== expected.get(row.id)) {
      mismatch++;
      fail(`${row.name}: pax hadir ${row.pax_in}, seharusnya ${expected.get(row.id)}`);
    }
  }
  if (!mismatch) log(`  ✓ pax hadir ${views[0].data.length} reservasi persis sesuai rencana`);

  const [tA, tB] = views.map((v) => computeTotals(v.data));
  if (JSON.stringify(tA) !== JSON.stringify(tB)) fail("rekap HP-1 dan HP-2 berbeda");
  const wantPax = [...expected.values()].reduce((a, b) => a + b, 0);
  if (tA.peopleInside !== wantPax) fail(`total orang masuk ${tA.peopleInside}, seharusnya ${wantPax}`);
  else log(`  ✓ rekap kedua HP sama: ${tA.peopleInside} orang masuk (${tA.pax.present}/${tA.pax.invited} pax undangan, walk-in ${tA.walkin.count} reservasi/${tA.walkin.pax} pax)`);

  const times = devs.flatMap((d) => d.times).sort((a, b) => a - b);
  const p95 = times[Math.min(times.length - 1, Math.floor(times.length * 0.95))];
  const max = times[times.length - 1];
  if (max > TARGET_MS) fail(`scan sampai konfirmasi terlama ${Math.round(max)} ms (target < ${TARGET_MS} ms)`);
  else log(`  ✓ waktu scan sampai tercatat: p95 ${Math.round(p95)} ms, terlama ${Math.round(max)} ms (target < ${TARGET_MS} ms)`);
}

let exitCode = 0;
try {
  await main();
} catch (e) {
  fail(`galat tak terduga: ${e?.message ?? e}`);
} finally {
  try {
    await cleanup();
  } catch (e) {
    console.log(`Peringatan: gagal membersihkan data gladi: ${e?.message ?? e}`);
  }
  if (problems.length) {
    console.log(`\nGLADI GAGAL: ${problems.length} masalah.`);
    exitCode = 1;
  } else {
    console.log("\nGLADI BERSIH: 30 check-in dari 2 perangkat tanpa galat dan tanpa angka dobel.");
  }
}
process.exit(exitCode);
