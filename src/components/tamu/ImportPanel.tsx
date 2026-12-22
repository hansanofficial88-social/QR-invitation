"use client";

import { ui } from "./ui";
import { useMemo, useState, type ChangeEvent } from "react";
import { parseGuestImport, summarizeImport, TEMPLATE_COLUMNS, type ImportResult } from "@/lib/tamu/import";
import type { FieldKey, GuestInput } from "@/lib/tamu/validate";
import { ConfirmDialog, Sheet } from "./Sheet";

const COL_LABEL: Record<FieldKey, string> = {
  nama: "Nama",
  pax: "Pax",
  jumlah_meja: "Jml meja",
  nomor_meja: "No. meja",
  kategori: "Kategori",
  no_wa: "No. WA",
  keterangan: "Keterangan",
};

type Step = "input" | "preview";

export function ImportPanel({
  existingNames,
  onImport,
  onClose,
}: {
  existingNames: string[];
  onImport: (rows: GuestInput[]) => Promise<number>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"file" | "paste">("file");
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("input");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  const summary = useMemo(() => (result ? summarizeImport(result.rows) : null), [result]);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name);
    const buf = await f.arrayBuffer();
    // UTF-8 dulu; kalau ada karakter rusak (file ANSI dari Excel lama), coba windows-1252.
    let t = new TextDecoder("utf-8").decode(buf);
    if (t.includes("\uFFFD")) t = new TextDecoder("windows-1252").decode(buf);
    setText(t);
    preview(t);
  }

  function preview(t = text) {
    setError(null);
    const r = parseGuestImport(t, existingNames);
    setResult(r);
    setOnlyProblems(false);
    if (!r.fileError) setStep("preview");
  }

  async function save() {
    if (!result) return;
    setBusy(true);
    setError(null);
    try {
      const n = await onImport(result.rows.filter((r) => r.data).map((r) => r.data!));
      setDone(n);
      setConfirming(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  if (done !== null) {
    return (
      <Sheet title="Impor selesai" onClose={onClose} footer={<button className={`${ui.primary} w-full`} onClick={onClose}>Tutup</button>}>
        <p className="text-lg" role="status">
          ✅ <b>{done}</b> tamu berhasil disimpan. Kode undangan dibuat otomatis.
        </p>
      </Sheet>
    );
  }

  const rows = result?.rows ?? [];
  const shown = onlyProblems ? rows.filter((r) => !r.data || r.warnings.length) : rows;

  return (
    <>
      <Sheet
        title="Impor tamu"
        wide
        onClose={onClose}
        footer={
          step === "input" ? (
            <button className={`${ui.primary} w-full`} disabled={!text.trim()} onClick={() => preview()}>
              Lihat pratinjau
            </button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button className={`${ui.secondary}`} onClick={() => setStep("input")} disabled={busy}>
                Kembali
              </button>
              <button
                className={`${ui.primary} flex-1`}
                disabled={!summary?.valid || busy}
                onClick={() => setConfirming(true)}
              >
                Simpan {summary?.valid ?? 0} tamu
              </button>
            </div>
          )
        }
      >
        {step === "input" && (
          <div className="space-y-4">
            <div className="flex gap-2" role="tablist">
              {(["file", "paste"] as const).map((m) => (
                <button
                  key={m}
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium ${
                    mode === m ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300"
                  }`}
                >
                  {m === "file" ? "Unggah CSV" : "Tempel dari Excel/Sheets"}
                </button>
              ))}
            </div>
            <p className="text-sm text-zinc-600">
              Kolom: <span className="font-mono">{TEMPLATE_COLUMNS.join(", ")}</span>. Wajib: nama dan pax. Jumlah meja
              bawaan 1. Nomor meja lebih dari satu dipisah koma.{" "}
              <a href="/tamu-template.csv" download className="inline-flex min-h-11 items-center underline">
                Unduh template
              </a>
            </p>
            {mode === "file" ? (
              <label className="block rounded-xl border-2 border-dashed border-zinc-300 p-6 text-center">
                <span className="block text-base font-medium">{fileName ?? "Pilih file .csv"}</span>
                <span className="block text-xs text-zinc-500">Pemisah koma, titik koma, atau tab terdeteksi otomatis.</span>
                <input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={onFile} className="mt-3 w-full text-sm" aria-label="File CSV" />
              </label>
            ) : (
              <label className="block">
                <span className="mb-1 block text-sm font-medium">
                  Salin sel dari Excel/Google Sheets (boleh dengan atau tanpa baris judul), lalu tempel di sini.
                </span>
                <textarea
                  className={`${ui.input} h-48 font-mono text-xs`}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={"nama\tpax\tjumlah_meja\tnomor_meja\tkategori\tno_wa\tketerangan\nPT Sinar Jaya\t8\t2\tA3, A4\tVIP\t0812…\t"}
                  aria-label="Data tempelan"
                />
              </label>
            )}
            {result?.fileError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
                {result.fileError}
              </p>
            )}
          </div>
        )}

        {step === "preview" && result && summary && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2 text-sm" data-testid="import-summary">
              <span className="rounded-full bg-zinc-100 px-3 py-1">{summary.total} baris</span>
              <span className="rounded-full bg-green-100 px-3 py-1 text-green-900">{summary.valid} siap disimpan</span>
              {summary.invalid > 0 && (
                <span className="rounded-full bg-red-100 px-3 py-1 text-red-900">{summary.invalid} salah (dilewati)</span>
              )}
              {summary.warned > 0 && (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-900">{summary.warned} peringatan</span>
              )}
              <span className="rounded-full bg-zinc-100 px-3 py-1">{summary.pax} pax</span>
            </div>
            {result.ignoredColumns.length > 0 && (
              <p className="text-sm text-amber-800">Kolom diabaikan: {result.ignoredColumns.join(", ")}</p>
            )}
            {!result.hasHeader && (
              <p className="text-sm text-zinc-600">Tanpa baris judul: kolom dibaca berurutan sesuai template.</p>
            )}
            {(summary.invalid > 0 || summary.warned > 0) && (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} className="h-5 w-5" />
                Tampilkan hanya baris bermasalah
              </label>
            )}
            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
                Gagal menyimpan, tidak ada yang tersimpan: {error}
              </p>
            )}
            <div className="overflow-x-auto rounded-lg border border-zinc-200">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-zinc-50 text-xs uppercase text-zinc-500">
                  <tr>
                    <th className="px-2 py-2">Baris</th>
                    {TEMPLATE_COLUMNS.map((c) => (
                      <th key={c} className="px-2 py-2">
                        {COL_LABEL[c]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr
                      key={r.line}
                      data-testid="import-row"
                      data-status={r.data ? (r.warnings.length ? "warning" : "ok") : "error"}
                      className={`border-t border-zinc-100 align-top ${!r.data ? "bg-red-50" : r.warnings.length ? "bg-amber-50" : ""}`}
                    >
                      <td className="px-2 py-2 font-mono text-xs text-zinc-500">
                        {r.data ? (r.warnings.length ? "⚠" : "✓") : "✗"} {r.line}
                      </td>
                      {TEMPLATE_COLUMNS.map((c) => (
                        <td key={c} className="px-2 py-2">
                          <span className={r.errors[c] ? "font-semibold text-red-700" : ""}>{r.fields[c] || ""}</span>
                          {r.errors[c] && <span className="block text-xs text-red-700">{r.errors[c]}</span>}
                          {c === "nama" &&
                            r.warnings.map((w) => (
                              <span key={w} className="block text-xs text-amber-800">
                                ⚠ {w}
                              </span>
                            ))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Sheet>

      {confirming && summary && (
        <ConfirmDialog
          title="Simpan tamu?"
          confirmLabel={`Ya, simpan ${summary.valid} tamu`}
          busy={busy}
          onCancel={() => setConfirming(false)}
          onConfirm={save}
          message={
            <>
              <p>
                <b>{summary.valid}</b> tamu ({summary.pax} pax) akan ditambahkan dan masing-masing mendapat kode undangan.
              </p>
              {summary.invalid > 0 && (
                <p className="mt-2 text-red-800">{summary.invalid} baris yang salah tidak ikut disimpan.</p>
              )}
              {summary.warned > 0 && (
                <p className="mt-2 text-amber-800">{summary.warned} baris punya peringatan tapi tetap disimpan.</p>
              )}
            </>
          }
        />
      )}
    </>
  );
}
