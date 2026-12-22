"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  checkIn,
  isAdmin,
  lookupCode,
  onCheckinsChange,
  recentCheckins,
  voidCheckin,
  walkIn,
  type RecentItem,
} from "@/lib/scan/api";
import { feedback, unlockAudio } from "@/lib/scan/feedback";
import {
  classify,
  createDeduper,
  defaultPax,
  errorCode,
  errorText,
  formatTime,
  historyLines,
  isOverQuota,
  isWellFormedCode,
  normalizeCode,
  tablesText,
  type GuestLookup,
  type ScanState,
} from "@/lib/scan/logic";
import { useQrCamera } from "@/lib/scan/useQrCamera";

type Result =
  | { kind: "none" }
  | { kind: "loading"; code: string }
  | { kind: "unknown"; code: string }
  | {
      kind: "guest";
      state: Exclude<ScanState, "unknown">;
      guest: GuestLookup;
      pax: number;
      requestId: string;
      busy: boolean;
      error: string;
    }
  | { kind: "done"; name: string; pax: number; over: boolean; walkin: boolean }
  | { kind: "error"; code: string; message: string };

type Mine = { checkinId: string; name: string; pax: number };

const MAX_PAX = 99;

const uuid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : // Cadangan untuk browser lama: tetap format UUID v4.
      "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
        (Number(c) ^ (Math.floor(Math.random() * 16) >> (Number(c) / 4))).toString(16),
      );

export default function ScanClient() {
  const [result, setResult] = useState<Result>({ kind: "none" });
  const [admin, setAdmin] = useState(false);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [recentError, setRecentError] = useState("");
  const [mine, setMine] = useState<Mine | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [manual, setManual] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [walkOpen, setWalkOpen] = useState(false);
  const [walk, setWalk] = useState({ name: "", pax: 1, tables: "", requestId: uuid(), busy: false, error: "" });
  const [confirm, setConfirm] = useState<null | { text: string; onYes: () => void }>(null);

  const dedupe = useRef(createDeduper());
  const seq = useRef(0);
  const walkRef = useRef<HTMLDetailsElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  // ---- daftar baru masuk -------------------------------------------------
  const loadRecent = useCallback(async () => {
    try {
      setRecent(await recentCheckins(8));
      setRecentError("");
    } catch (e) {
      setRecentError(errorText((e as Error).message));
    }
  }, []);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const first = setTimeout(() => void loadRecent(), 0);
    const stop = onCheckinsChange(() => {
      clearTimeout(t);
      t = setTimeout(() => void loadRecent(), 300);
    });
    void isAdmin().then(setAdmin);
    return () => {
      clearTimeout(first);
      clearTimeout(t);
      stop();
    };
  }, [loadRecent]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (confirm && !d.open) d.showModal();
    if (!confirm && d.open) d.close();
  }, [confirm]);

  // ---- proses kode -------------------------------------------------------
  const lookup = useCallback(async (raw: string, opts: { silent?: boolean; note?: string } = {}) => {
    const code = normalizeCode(raw);
    if (!code) return;
    const my = ++seq.current;
    if (!isWellFormedCode(code)) {
      setResult({ kind: "unknown", code });
      if (!opts.silent) feedback("error");
      return;
    }
    setResult({ kind: "loading", code });
    try {
      const guest = await lookupCode(code);
      if (my !== seq.current) return; // sudah ada scan yang lebih baru
      const state = classify(guest);
      if (!guest || state === "unknown") {
        setResult({ kind: "unknown", code });
        if (!opts.silent) feedback("error");
        return;
      }
      setResult({
        kind: "guest",
        state,
        guest,
        pax: defaultPax(guest),
        requestId: uuid(),
        busy: false,
        error: opts.note ?? "",
      });
      if (!opts.silent) feedback(state === "full" ? "warn" : "ok");
    } catch (e) {
      if (my !== seq.current) return;
      setResult({ kind: "error", code, message: errorText((e as Error).message) });
      if (!opts.silent) feedback("error");
    }
  }, []);

  const onScanText = useCallback(
    (text: string) => {
      if (!dedupe.current.accept(text, Date.now())) return;
      void lookup(text);
    },
    [lookup],
  );

  const cam = useQrCamera(onScanText);

  // ---- konfirmasi hadir --------------------------------------------------
  const doCheckIn = useCallback(
    async (r: Extract<Result, { kind: "guest" }>, allowOver: boolean) => {
      setResult({ ...r, busy: true, error: "" });
      try {
        const row = await checkIn({ code: r.guest.code, pax: r.pax, allowOver, requestId: r.requestId });
        feedback("ok");
        setMine({ checkinId: row.id, name: r.guest.name, pax: row.pax_in });
        setResult({ kind: "done", name: r.guest.name, pax: row.pax_in, over: row.is_over_quota, walkin: false });
        void loadRecent();
      } catch (e) {
        const msg = (e as Error).message;
        feedback("error");
        if (errorCode(msg) === "MELEBIHI_JATAH") {
          // HP lain baru saja check-in tamu yang sama: muat ulang status terbaru.
          await lookup(r.guest.code, {
            silent: true,
            note: "Data baru berubah (HP lain baru check-in tamu ini). Periksa sisa pax lalu konfirmasi lagi.",
          });
        } else {
          // Request id tetap sama, jadi "coba lagi" tidak akan tercatat dobel.
          setResult({ ...r, busy: false, error: errorText(msg) });
        }
      }
    },
    [loadRecent, lookup],
  );

  const onConfirm = (r: Extract<Result, { kind: "guest" }>) => {
    unlockAudio();
    const over = isOverQuota(r.guest, r.pax);
    if (!over) return void doCheckIn(r, false);
    const extra = r.guest.pax_in + r.pax - r.guest.pax;
    setConfirm({
      text: `${r.guest.name}: jatah ${r.guest.pax} pax, sudah masuk ${r.guest.pax_in}. Masukkan ${r.pax} orang berarti kelebihan ${extra} pax dan akan ditandai di rekap. Lanjutkan?`,
      onYes: () => void doCheckIn(r, true),
    });
  };

  // ---- batalkan check-in terakhir ---------------------------------------
  const onUndo = () => {
    if (!mine) return;
    unlockAudio();
    setConfirm({
      text: `Batalkan check-in terakhir: ${mine.name} (${mine.pax} pax)?`,
      onYes: async () => {
        setUndoBusy(true);
        try {
          await voidCheckin(mine.checkinId);
          feedback("warn");
          setToast(`Check-in ${mine.name} dibatalkan.`);
          setMine(null);
          setResult({ kind: "none" });
          dedupe.current.reset();
          void loadRecent();
        } catch (e) {
          feedback("error");
          setToast(errorText((e as Error).message));
          if (errorCode((e as Error).message) === "SUDAH_DIBATALKAN") setMine(null);
        } finally {
          setUndoBusy(false);
        }
      },
    });
  };

  // ---- cadangan: ketik kode, foto QR ------------------------------------
  const onManual = (e: FormEvent) => {
    e.preventDefault();
    unlockAudio();
    dedupe.current.reset();
    void lookup(manual);
    setManual("");
  };

  const onPhoto = async (file: File | undefined) => {
    if (!file) return;
    unlockAudio();
    setPhotoBusy(true);
    try {
      const text = await cam.decodeFile(file);
      if (text) {
        dedupe.current.reset();
        void lookup(text);
      } else {
        feedback("error");
        setResult({ kind: "error", code: "", message: "QR tidak terbaca di foto. Pastikan QR utuh, tidak buram, dan tidak silau." });
      }
    } catch {
      setResult({ kind: "error", code: "", message: "Foto gagal dibaca. Coba ambil foto lagi." });
    } finally {
      setPhotoBusy(false);
    }
  };

  // ---- walk-in -----------------------------------------------------------
  const openWalkIn = () => {
    setWalkOpen(true);
    setTimeout(() => {
      walkRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      walkRef.current?.querySelector<HTMLInputElement>("input")?.focus();
    }, 50);
  };

  const onWalkIn = async (e: FormEvent) => {
    e.preventDefault();
    unlockAudio();
    if (!walk.name.trim()) return setWalk({ ...walk, error: "Nama wajib diisi." });
    setWalk({ ...walk, busy: true, error: "" });
    try {
      const r = await walkIn({ name: walk.name.trim(), pax: walk.pax, tables: walk.tables.trim(), requestId: walk.requestId });
      feedback("ok");
      setMine({ checkinId: r.checkin.id, name: r.guest.name, pax: r.checkin.pax_in });
      setResult({ kind: "done", name: r.guest.name, pax: r.checkin.pax_in, over: false, walkin: true });
      setWalk({ name: "", pax: 1, tables: "", requestId: uuid(), busy: false, error: "" });
      setWalkOpen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
      void loadRecent();
    } catch (err) {
      feedback("error");
      setWalk((w) => ({ ...w, busy: false, error: errorText((err as Error).message) }));
    }
  };

  // ---- tampilan ----------------------------------------------------------
  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-28 pt-4 text-[17px]" onPointerDown={unlockAudio}>
      <h1 className="sr-only">Scan pintu masuk</h1>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* Kamera */}
        <section aria-label="Kamera">
          <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-neutral-900 text-white">
            <video
              ref={cam.videoRef}
              playsInline
              muted
              autoPlay
              className={`absolute inset-0 h-full w-full object-cover ${cam.status === "on" ? "" : "opacity-0"}`}
            />
            {cam.status === "on" ? (
              <>
                <div
                  aria-hidden
                  className="absolute inset-[16%] rounded-2xl border-4 border-orange-500 shadow-[0_0_0_999px_rgba(0,0,0,0.45)]"
                />
                <p className="absolute inset-x-0 bottom-3 text-center text-sm font-semibold drop-shadow">
                  Arahkan QR ke dalam bingkai
                </p>
                <button
                  type="button"
                  onClick={cam.stop}
                  className="absolute right-3 top-3 min-h-11 rounded-lg bg-black/60 px-3 text-sm font-semibold"
                >
                  Matikan kamera
                </button>
              </>
            ) : (
              <div className="absolute inset-0 grid place-items-center p-6 text-center">
                <div className="max-w-xs">
                  <p className="text-2xl font-extrabold">
                    {cam.status === "starting" ? "Menyalakan kamera…" : "Pindai QR undangan"}
                  </p>
                  {cam.message && <p className="mt-2 text-neutral-200">{cam.message}</p>}
                  {cam.status !== "starting" && cam.status !== "unsupported" && (
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudio();
                        void cam.start();
                      }}
                      className="mt-4 min-h-12 rounded-xl bg-orange-700 px-5 font-bold text-white"
                    >
                      Nyalakan kamera
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <form onSubmit={onManual} className="mt-3 flex gap-2">
            <label htmlFor="kode" className="sr-only">
              Kode undangan
            </label>
            <input
              id="kode"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="Ketik kode, mis. K7P2QX"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={12}
              className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-neutral-300 bg-white px-3 font-mono text-lg uppercase tracking-widest text-neutral-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal dark:border-neutral-600 dark:bg-neutral-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={!manual.trim()}
              className="min-h-12 rounded-xl border-2 border-neutral-900 px-4 font-bold disabled:opacity-40 dark:border-white"
            >
              Cari
            </button>
          </form>
          <label className="mt-2 flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-2 border-dashed border-neutral-400 px-4 font-semibold">
            {photoBusy ? "Membaca foto…" : "Ambil foto QR"}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              disabled={photoBusy}
              onChange={(e) => {
                void onPhoto(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {cam.engine && (
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Pembaca QR: {cam.engine === "native" ? "bawaan browser" : "jsQR (cadangan)"}
            </p>
          )}
        </section>

        {/* Hasil */}
        <section aria-live="polite" aria-label="Hasil scan">
          <ResultCard
            result={result}
            admin={admin}
            onPax={(pax) => result.kind === "guest" && setResult({ ...result, pax })}
            onConfirm={() => result.kind === "guest" && onConfirm(result)}
            onWalkIn={openWalkIn}
            onRetry={(code) => void lookup(code)}
          />

          {toast && (
            <p role="status" className="mt-3 rounded-xl bg-neutral-900 px-4 py-3 font-semibold text-white">
              {toast}
            </p>
          )}

          <div className="mt-5 flex items-center justify-between gap-2">
            <h2 className="text-xl font-extrabold">Baru masuk</h2>
            <button
              type="button"
              onClick={onUndo}
              disabled={!mine || undoBusy}
              className="min-h-11 rounded-xl border-2 border-red-700 px-3 text-sm font-bold text-red-700 disabled:opacity-40 dark:border-red-400 dark:text-red-400"
            >
              {mine ? `Batalkan: ${truncate(mine.name, 18)} (${mine.pax})` : "Batalkan check-in terakhir"}
            </button>
          </div>
          {recentError && <p className="mt-2 text-sm text-red-700 dark:text-red-400">{recentError}</p>}
          <ul className="mt-2 divide-y divide-neutral-200 dark:divide-neutral-700">
            {recent.length === 0 && <li className="py-3 text-neutral-500 dark:text-neutral-400">Belum ada yang check-in.</li>}
            {recent.map((r) => (
              <li key={r.id} className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="min-w-0">
                  <span className="font-semibold">{r.guests?.name ?? "(tamu dihapus)"}</span>
                  {r.guests?.is_walkin && <Tag tone="neutral">walk-in</Tag>}
                  {r.is_over_quota && <Tag tone="warn">kelebihan</Tag>}
                </span>
                <span className="shrink-0 text-sm text-neutral-500 dark:text-neutral-400">
                  {r.pax_in} pax · {formatTime(r.scanned_at)}
                </span>
              </li>
            ))}
          </ul>

          {/* Walk-in */}
          <details
            ref={walkRef}
            open={walkOpen}
            onToggle={(e) => setWalkOpen((e.target as HTMLDetailsElement).open)}
            className="mt-6 rounded-2xl border-2 border-neutral-200 p-4 dark:border-neutral-700"
          >
            <summary className="flex min-h-11 cursor-pointer items-center text-lg font-bold">
              Tamu tanpa undangan (walk-in)
            </summary>
            <form onSubmit={onWalkIn} className="mt-3 grid gap-3">
              <label className="grid gap-1">
                <span className="font-semibold">Nama tamu / rombongan</span>
                <input
                  value={walk.name}
                  onChange={(e) => setWalk({ ...walk, name: e.target.value })}
                  required
                  maxLength={120}
                  className="min-h-12 rounded-xl border-2 border-neutral-300 bg-white px-3 text-neutral-900 dark:border-neutral-600 dark:bg-neutral-900 dark:text-white"
                />
              </label>
              <div className="grid gap-1">
                <span className="font-semibold">Pax</span>
                <Stepper value={walk.pax} min={1} max={MAX_PAX} onChange={(pax) => setWalk({ ...walk, pax })} label="Pax walk-in" />
              </div>
              <label className="grid gap-1">
                <span className="font-semibold">
                  Meja <span className="font-normal text-neutral-500 dark:text-neutral-400">(opsional, pisahkan dengan koma)</span>
                </span>
                <input
                  value={walk.tables}
                  onChange={(e) => setWalk({ ...walk, tables: e.target.value })}
                  placeholder="mis. B2"
                  maxLength={60}
                  className="min-h-12 rounded-xl border-2 border-neutral-300 bg-white px-3 uppercase text-neutral-900 dark:border-neutral-600 dark:bg-neutral-900 dark:text-white"
                />
              </label>
              {walk.error && <p className="text-red-700 dark:text-red-400">{walk.error}</p>}
              <button
                type="submit"
                disabled={walk.busy}
                className="min-h-12 rounded-xl bg-orange-700 font-bold text-white disabled:opacity-50"
              >
                {walk.busy ? "Menyimpan…" : `Catat hadir (${walk.pax} pax)`}
              </button>
            </form>
          </details>
        </section>
      </div>

      <dialog
        ref={dialogRef}
        onClose={() => setConfirm(null)}
        className="m-auto max-w-sm rounded-2xl p-5 text-neutral-900 backdrop:bg-black/60"
      >
        <p className="text-lg">{confirm?.text}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => setConfirm(null)} className="min-h-12 rounded-xl border-2 border-neutral-900 px-4 font-bold">
            Tidak
          </button>
          <button
            type="button"
            onClick={() => {
              const yes = confirm?.onYes;
              setConfirm(null);
              yes?.();
            }}
            className="min-h-12 rounded-xl bg-orange-700 px-4 font-bold text-white"
          >
            Ya, lanjutkan
          </button>
        </div>
      </dialog>
    </main>
  );
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}

function Tag({ tone, children }: { tone: "ok" | "warn" | "bad" | "neutral"; children: React.ReactNode }) {
  const cls = {
    ok: "bg-green-700 text-white",
    warn: "bg-amber-400 text-neutral-900",
    bad: "bg-red-700 text-white",
    neutral: "bg-neutral-200 text-neutral-800 dark:bg-neutral-700 dark:text-neutral-100",
  }[tone];
  return <span className={`ml-2 inline-block rounded-full px-2.5 py-0.5 align-middle text-xs font-bold ${cls}`}>{children}</span>;
}

function Stepper({
  value,
  min,
  max,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  label: string;
}) {
  return (
    <div className="flex items-center gap-3" role="group" aria-label={label}>
      <button
        type="button"
        aria-label="Kurangi"
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        className="h-14 w-14 rounded-xl border-2 border-neutral-900 text-3xl font-bold disabled:opacity-30 dark:border-white"
      >
        −
      </button>
      <output aria-live="polite" className="min-w-[2.5ch] text-center text-5xl font-extrabold tabular-nums">
        {value}
      </output>
      <button
        type="button"
        aria-label="Tambah"
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        className="h-14 w-14 rounded-xl border-2 border-neutral-900 text-3xl font-bold disabled:opacity-30 dark:border-white"
      >
        +
      </button>
    </div>
  );
}

function ResultCard({
  result,
  admin,
  onPax,
  onConfirm,
  onWalkIn,
  onRetry,
}: {
  result: Result;
  admin: boolean;
  onPax: (n: number) => void;
  onConfirm: () => void;
  onWalkIn: () => void;
  onRetry: (code: string) => void;
}) {
  const box = "rounded-2xl border-4 p-5";

  if (result.kind === "none") {
    return (
      <div className={`${box} border-neutral-200 text-neutral-500 dark:border-neutral-700 dark:text-neutral-400`}>
        <p className="text-2xl font-extrabold text-neutral-800 dark:text-neutral-100">Siap memindai</p>
        <p className="mt-1">Hasil scan tampil di sini. Kehadiran baru tercatat setelah Konfirmasi hadir.</p>
      </div>
    );
  }

  if (result.kind === "loading") {
    return (
      <div className={`${box} border-neutral-300 dark:border-neutral-600`}>
        <p className="font-mono text-lg tracking-widest">{result.code}</p>
        <p className="mt-1 text-2xl font-extrabold">Mencari…</p>
      </div>
    );
  }

  if (result.kind === "unknown") {
    return (
      <div className={`${box} border-red-700 bg-red-50 text-red-950 dark:bg-red-950 dark:text-red-50`}>
        <Tag tone="bad">Kode tidak dikenal</Tag>
        <p className="mt-2 break-all font-mono text-3xl font-extrabold tracking-widest">{result.code}</p>
        <p className="mt-2">Kode ini tidak ada di daftar tamu. Cek ulang kodenya, atau catat sebagai walk-in.</p>
        <button type="button" onClick={onWalkIn} className="mt-4 min-h-12 w-full rounded-xl bg-red-700 font-bold text-white">
          Catat sebagai walk-in
        </button>
      </div>
    );
  }

  if (result.kind === "error") {
    return (
      <div className={`${box} border-red-700`}>
        <Tag tone="bad">Gagal</Tag>
        <p className="mt-2 text-lg font-semibold">{result.message}</p>
        {result.code && (
          <button type="button" onClick={() => onRetry(result.code)} className="mt-4 min-h-12 w-full rounded-xl border-2 border-neutral-900 font-bold dark:border-white">
            Coba lagi
          </button>
        )}
      </div>
    );
  }

  if (result.kind === "done") {
    return (
      <div className={`${box} border-green-700 bg-green-50 text-green-950 dark:bg-green-950 dark:text-green-50`}>
        <Tag tone="ok">Tercatat hadir</Tag>
        {result.walkin && <Tag tone="neutral">walk-in</Tag>}
        {result.over && <Tag tone="warn">kelebihan pax</Tag>}
        <p className="mt-2 text-3xl font-extrabold leading-tight">{result.name}</p>
        <p className="mt-1 text-xl">{result.pax} orang masuk. Silakan scan tamu berikutnya.</p>
      </div>
    );
  }

  // kind === "guest"
  const g = result.guest;
  const over = isOverQuota(g, result.pax);
  const full = result.state === "full";
  const canOver = admin;
  const maxPax = canOver ? MAX_PAX : Math.max(1, g.pax_left);
  const tone =
    result.state === "valid"
      ? "border-green-700"
      : result.state === "partial"
        ? "border-sky-700"
        : "border-amber-500 bg-amber-50 text-amber-950 dark:bg-amber-950 dark:text-amber-50";
  const label = { valid: "Undangan valid", partial: "Sebagian sudah masuk", full: "Jatah habis" }[result.state];

  return (
    <div className={`${box} ${tone}`}>
      <Tag tone={full ? "warn" : result.state === "valid" ? "ok" : "neutral"}>{label}</Tag>
      {g.is_walkin && <Tag tone="neutral">walk-in</Tag>}
      <p className="mt-2 text-3xl font-extrabold leading-tight">{g.name}</p>
      <p className="mt-1 text-lg">
        {[g.category, tablesText(g.table_labels)].filter(Boolean).join(" · ")}
      </p>
      <p className="mt-1 font-mono text-sm tracking-widest text-neutral-500 dark:text-neutral-400">{g.code}</p>

      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Stat label="Jatah" value={g.pax} />
        <Stat label="Sudah masuk" value={g.pax_in} />
        <Stat label="Sisa" value={g.pax_left} strong />
      </dl>

      {g.history.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {historyLines(g).map((line, i) => (
            <li key={i}>• {line}</li>
          ))}
        </ul>
      )}
      {g.note && <p className="mt-2 text-sm italic">Catatan: {g.note}</p>}

      {full && !canOver ? (
        <p className="mt-4 rounded-xl bg-amber-200 p-3 font-semibold text-amber-950">
          Jatah pax sudah habis. Kalau tamu tetap perlu masuk, panggil admin untuk mencatat kelebihan pax.
        </p>
      ) : (
        <>
          <p className="mt-4 font-semibold">Orang yang masuk</p>
          <Stepper value={result.pax} min={1} max={maxPax} onChange={onPax} label="Orang yang masuk" />
          {over && (
            <p className="mt-2 rounded-xl bg-amber-200 p-3 text-sm font-semibold text-amber-950">
              Melebihi jatah sebanyak {g.pax_in + result.pax - g.pax} pax. Akan diminta konfirmasi dan ditandai di rekap.
            </p>
          )}
          {result.error && <p className="mt-2 font-semibold text-red-700 dark:text-red-400">{result.error}</p>}
          <button
            type="button"
            onClick={onConfirm}
            disabled={result.busy}
            className={`mt-4 min-h-14 w-full rounded-xl text-lg font-extrabold text-white disabled:opacity-50 ${over ? "bg-amber-700" : "bg-green-700"}`}
          >
            {result.busy ? "Menyimpan…" : over ? `Konfirmasi kelebihan (${result.pax} orang)` : `Konfirmasi hadir (${result.pax} orang)`}
          </button>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="rounded-xl bg-black/5 p-2 dark:bg-white/10">
      <dt className="text-xs font-semibold uppercase tracking-wide opacity-75">{label}</dt>
      <dd className={`text-3xl font-extrabold tabular-nums ${strong ? "text-orange-700 dark:text-orange-400" : ""}`}>{value}</dd>
    </div>
  );
}
