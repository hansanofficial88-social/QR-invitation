#!/usr/bin/env node
// Buat 100 tamu CONTOH untuk pengujian M2 (bukan tamu asli).
//
//   node scripts/seed-tamu-contoh.mjs              -> data/tamu-contoh-100.csv (untuk diimpor lewat UI /tamu)
//   node scripts/seed-tamu-contoh.mjs --sql        -> juga supabase/seed/10_m2_tamu.sql (masuk saat `supabase db reset`)
//   node scripts/seed-tamu-contoh.mjs --jumlah 250 -> jumlah lain
//
// Penanda data contoh: nama diawali "[CONTOH]", keterangan memuat "DATA CONTOH",
// dan nomor WA memakai blok 0812-0000-xxxx yang sengaja palsu.
// Hasilnya deterministik (seed tetap), jadi file yang sama tiap dijalankan.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const withSql = args.includes("--sql");
const jIdx = args.indexOf("--jumlah");
const COUNT = jIdx >= 0 ? Number(args[jIdx + 1]) : 100;
if (!Number.isInteger(COUNT) || COUNT < 1 || COUNT > 2000) {
  console.error("--jumlah harus 1 sampai 2000");
  process.exit(1);
}

export const PREFIX = "[CONTOH] ";
export const NOTE_TAG = "DATA CONTOH";

// PRNG mulberry32, seed tetap
let state = 20261222;
const rnd = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (a) => a[Math.floor(rnd() * a.length)];

const DEPAN = ["Budi", "Siti", "Andi", "Dewi", "Rudi", "Rina", "Agus", "Wulan", "Hendra", "Maya", "Joko", "Putri", "Bayu", "Lestari", "Fajar", "Indah", "Yusuf", "Ratna", "Dimas", "Ayu"];
const BELAKANG = ["Santoso", "Wijaya", "Pratama", "Lestari", "Saputra", "Hidayat", "Kusuma", "Nugroho", "Siregar", "Halim", "Gunawan", "Rahmawati", "Setiawan", "Purnama", "Hakim"];
const PERUSAHAAN = ["PT Sinar Contoh", "CV Maju Contoh", "PT Nusantara Contoh", "Komunitas Contoh", "Yayasan Contoh", "PT Karya Contoh", "Toko Contoh Jaya", "Koperasi Contoh"];
const MEDIA = ["Harian Contoh", "Radio Contoh FM", "Portal Berita Contoh", "TV Contoh"];
const KETERANGAN = ["", "", "", "Datang setelah 19.00", "Butuh kursi roda", "Vegetarian", "Bawa anak kecil", "Konfirmasi via WA"];

const rows = [];
const usedTables = new Set();
let tableSeq = 0;
const nextTables = (n) => {
  const out = [];
  while (out.length < n) {
    const label = String.fromCharCode(65 + Math.floor(tableSeq / 12)) + ((tableSeq % 12) + 1);
    tableSeq++;
    if (!usedTables.has(label)) {
      usedTables.add(label);
      out.push(label);
    }
  }
  return out;
};

for (let i = 1; i <= COUNT; i++) {
  const r = rnd();
  let nama, kategori, pax;
  if (r < 0.15) {
    kategori = "VIP";
    nama = `Bpk/Ibu ${pick(DEPAN)} ${pick(BELAKANG)}`;
    pax = 1 + Math.floor(rnd() * 3);
  } else if (r < 0.35) {
    kategori = "Mitra";
    nama = `${pick(PERUSAHAAN)} ${i}`;
    pax = 4 + Math.floor(rnd() * 9);
  } else if (r < 0.45) {
    kategori = "Media";
    nama = `${pick(MEDIA)} (${pick(DEPAN)})`;
    pax = 1 + Math.floor(rnd() * 2);
  } else {
    kategori = "Umum";
    nama = `${pick(DEPAN)} ${pick(BELAKANG)}`;
    pax = 1 + Math.floor(rnd() * 4);
  }
  const jumlahMeja = pax > 6 ? Math.ceil(pax / 6) : kategori === "VIP" || kategori === "Mitra" || rnd() < 0.5 ? 1 : 0;
  // Sebagian tamu umum belum dapat nomor meja, supaya filter "Belum ada meja" teruji.
  const meja = jumlahMeja > 0 && !(kategori === "Umum" && rnd() < 0.3) ? nextTables(jumlahMeja) : [];
  const noWa = rnd() < 0.8 ? `08120000${String(i).padStart(4, "0")}` : "";
  const ket = [NOTE_TAG, pick(KETERANGAN)].filter(Boolean).join(" - ");
  rows.push({
    nama: `${PREFIX}${nama}`,
    pax,
    jumlah_meja: Math.max(jumlahMeja, meja.length),
    nomor_meja: meja.join(", "),
    kategori,
    no_wa: noWa,
    keterangan: ket,
  });
}

const csvCell = (v) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const header = ["nama", "pax", "jumlah_meja", "nomor_meja", "kategori", "no_wa", "keterangan"];
const csv = [header.join(","), ...rows.map((r) => header.map((h) => csvCell(r[h])).join(","))].join("\r\n") + "\r\n";

const csvPath = join(root, "data", `tamu-contoh-${COUNT}.csv`);
writeFileSync(csvPath, "\uFEFF" + csv, "utf8");
console.log(`Tulis ${COUNT} tamu contoh -> ${csvPath}`);

if (withSql) {
  const q = (s) => (s === "" || s == null ? "null" : `'${String(s).replace(/'/g, "''")}'`);
  const arr = (s) => (s ? `array[${s.split(", ").map(q).join(",")}]::text[]` : "'{}'::text[]");
  const values = rows
    .map((r) => `  (${q(r.nama)}, ${r.pax}, ${r.jumlah_meja}, ${arr(r.nomor_meja)}, ${q(r.kategori)}, ${q(r.no_wa)}, ${q(r.keterangan)})`)
    .join(",\n");
  const sql = `-- M2: ${COUNT} tamu CONTOH (bukan tamu asli). Dibuat oleh scripts/seed-tamu-contoh.mjs --sql.
-- Kode undangan dibuat database (default gen_guest_code()). Acara: acara pertama.
insert into guests (event_id, name, pax, table_count, table_labels, category, phone, note)
select (select id from events order by created_at limit 1), v.*
from (values
${values}
) as v(name, pax, table_count, table_labels, category, phone, note);
`;
  const sqlPath = join(root, "supabase", "seed", "10_m2_tamu.sql");
  mkdirSync(dirname(sqlPath), { recursive: true });
  writeFileSync(sqlPath, sql, "utf8");
  console.log(`Tulis seed SQL -> ${sqlPath}`);
}
