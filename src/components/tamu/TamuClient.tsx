"use client";

import { ui } from "./ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  filterOptions,
  filterRows,
  guestState,
  sortRows,
  STATUS_LABEL,
  tableLabels,
  type GuestState,
  type GuestStatusRow,
  type RekapFilter,
} from "@/lib/rekap";
import Link from "next/link";
import { SELECTION_KEY } from "@/lib/qr/sheet";
import {
  createGuest,
  deleteGuest,
  getEvent,
  importGuests,
  listGuests,
  onGuestsChange,
  updateGuest,
  type EventInfo,
} from "@/lib/tamu/api";
import type { GuestInput } from "@/lib/tamu/validate";
import { GuestForm } from "./GuestForm";
import { ImportPanel } from "./ImportPanel";

const STATE_STYLE: Record<GuestState, string> = {
  belum: "bg-zinc-100 text-zinc-700",
  sebagian: "bg-amber-100 text-amber-900",
  hadir: "bg-green-100 text-green-900",
  lebih: "bg-red-100 text-red-900",
  walkin: "bg-sky-100 text-sky-900",
};

type Editing = { guest: GuestStatusRow | null } | null;

export default function TamuClient({ isAdmin }: { isAdmin: boolean }) {
  const [rows, setRows] = useState<GuestStatusRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Required<RekapFilter>>({ q: "", status: "semua", category: "semua", table: "semua" });
  const [editing, setEditing] = useState<Editing>(null);
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [event, setEvent] = useState<EventInfo | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Nomor urut permintaan: jawaban lama (mis. dari realtime) tidak boleh menimpa yang lebih baru.
  const loadSeq = useRef(0);
  const load = useCallback(async (): Promise<GuestStatusRow[] | null> => {
    const seq = ++loadSeq.current;
    try {
      const data = await listGuests();
      if (seq !== loadSeq.current) return null;
      setRows(data);
      setLoadError(null);
      return data;
    } catch (e) {
      if (seq !== loadSeq.current) return null;
      setLoadError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, []);

  useEffect(() => {
    void load();
    getEvent().then(setEvent, () => setEvent(null));
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = onGuestsChange(() => {
      clearTimeout(t);
      t = setTimeout(() => void load(), 400);
    });
    return () => {
      clearTimeout(t);
      off();
    };
  }, [load]);

  const say = (msg: string) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  };

  const options = useMemo(() => filterOptions(rows ?? []), [rows]);
  const shown = useMemo(() => sortRows(filterRows(rows ?? [], filter), "name"), [rows, filter]);
  const totals = useMemo(() => {
    const list = (rows ?? []).filter((g) => !g.is_walkin);
    return { count: list.length, pax: list.reduce((s, g) => s + g.pax, 0) };
  }, [rows]);
  const filtered = filter.q !== "" || filter.status !== "semua" || filter.category !== "semua" || filter.table !== "semua";

  async function save(data: GuestInput) {
    if (editing?.guest) {
      await updateGuest(editing.guest.id, data);
      say(`Perubahan ${data.name} disimpan.`);
    } else {
      const g = await createGuest(data);
      say(`${data.name} ditambahkan, kode ${g.code}.`);
    }
    // Muat ulang dulu, baru tutup form: daftar yang terlihat sudah memuat perubahan.
    await load();
    setEditing(null);
  }

  async function remove() {
    const g = editing?.guest;
    if (!g) return;
    try {
      await deleteGuest(g.id);
    } catch (e) {
      // Mis. tamu baru saja di-scan di HP lain: muat ulang supaya form menampilkan status terbaru.
      const fresh = (await load())?.find((x) => x.id === g.id);
      if (fresh) setEditing({ guest: fresh });
      throw e;
    }
    await load();
    setEditing(null);
    say(`${g.name} dihapus.`);
  }

  async function doImport(list: GuestInput[]) {
    const n = await importGuests(list);
    await load();
    return n;
  }

  const select = (key: "status" | "category" | "table", label: string, opts: { value: string; label: string }[]) => (
    <label className="min-w-0 flex-1">
      <span className="sr-only">{label}</span>
      <select
        className={`${ui.input} py-2 text-sm`}
        value={filter[key]}
        onChange={(e) => setFilter((f) => ({ ...f, [key]: e.target.value }))}
        aria-label={label}
      >
        {opts.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 pb-28">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted" data-testid="tamu-total">
          {rows ? `${totals.count} reservasi · ${totals.pax} pax` : "Memuat…"}
        </p>
        <div className="flex flex-wrap gap-2 whitespace-nowrap">
          {rows && rows.length > 0 && (
            <Link
              href={filtered && shown.length ? "/tamu/cetak?sel=1" : "/tamu/cetak"}
              onClick={() => {
                // Pilihan disimpan di sessionStorage, bukan di URL (URL ratusan UUID kena error 431).
                if (filtered && shown.length) sessionStorage.setItem(SELECTION_KEY, shown.map((g) => g.id).join(","));
              }}
              className={`${ui.secondary} py-2 text-sm`}
            >
              {filtered ? `Cetak kartu (${shown.length})` : "Cetak semua kartu"}
            </Link>
          )}
          {isAdmin && (
            <button className={`${ui.secondary} py-2 text-sm`} onClick={() => setImporting(true)}>
              Impor CSV / tempel
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        <input
          type="search"
          className={`${ui.input}`}
          placeholder="Cari nama, kode, meja…"
          value={filter.q}
          onChange={(e) => setFilter((f) => ({ ...f, q: e.target.value }))}
          aria-label="Cari tamu"
        />
        <div className="flex gap-2">
          {select("status", "Filter status hadir", [
            { value: "semua", label: "Status" },
            { value: "belum", label: STATUS_LABEL.belum },
            { value: "datang", label: "Sudah datang" },
            { value: "sebagian", label: STATUS_LABEL.sebagian },
            { value: "hadir", label: STATUS_LABEL.hadir },
            { value: "lebih", label: STATUS_LABEL.lebih },
            { value: "walkin", label: STATUS_LABEL.walkin },
          ])}
          {select("category", "Filter kategori", [
            { value: "semua", label: "Kategori" },
            ...options.categories.map((c) => ({ value: c, label: c })),
          ])}
          {select("table", "Filter meja", [
            { value: "semua", label: "Meja" },
            ...options.tables.map((t) => ({ value: t, label: t })),
          ])}
        </div>
        {filtered && (
          <div className="flex items-center justify-between text-sm text-muted">
            <span data-testid="tamu-filtered">{shown.length} cocok</span>
            <button
              className="inline-flex min-h-11 items-center underline"
              onClick={() => setFilter({ q: "", status: "semua", category: "semua", table: "semua" })}
            >
              Hapus filter
            </button>
          </div>
        )}
      </div>

      {loadError && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
          Gagal memuat tamu: {loadError}{" "}
          <button className="inline-flex min-h-11 items-center underline" onClick={() => void load()}>
            Coba lagi
          </button>
        </p>
      )}

      {rows && rows.length === 0 && (
        <div className="rounded-xl border border-dashed border-line p-8 text-center text-muted">
          <p className="text-base font-medium">Belum ada tamu.</p>
          {isAdmin && <p className="mt-1 text-sm">Tambah satu per satu, atau impor dari CSV / Excel.</p>}
        </div>
      )}
      {rows && rows.length > 0 && shown.length === 0 && (
        <p className="py-8 text-center text-muted">Tidak ada tamu yang cocok.</p>
      )}

      <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-background" data-testid="tamu-list">
        {shown.map((g) => {
          const st = guestState(g);
          const tables = tableLabels(g);
          return (
            <li key={g.id}>
              <button
                className="flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-soft disabled:cursor-default"
                onClick={() => setEditing({ guest: g })}
                disabled={!isAdmin}
                aria-label={`${isAdmin ? "Edit" : "Lihat"} ${g.name}`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{g.name}</p>
                  <p className="mt-0.5 text-sm text-muted">
                    <span className="font-mono tracking-wider">{g.code}</span>
                    {" · "}
                    {g.pax} pax
                    {" · "}
                    {tables.length ? `Meja ${tables.join(", ")}` : `${g.table_count} meja`}
                    {g.category ? ` · ${g.category}` : ""}
                  </p>
                  {g.note && <p className="truncate text-xs text-muted">{g.note}</p>}
                </div>
                <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${STATE_STYLE[st]}`}>
                  {STATUS_LABEL[st]}
                  {st === "sebagian" ? ` ${g.pax_in}/${g.pax}` : ""}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {isAdmin && (
        <button
          className={`${ui.primary} fixed bottom-20 right-4 z-30 rounded-full px-5 py-3 shadow-lg`}
          onClick={() => setEditing({ guest: null })}
        >
          + Tambah tamu
        </button>
      )}

      {toast && (
        <div
          className="fixed inset-x-4 bottom-36 z-40 mx-auto max-w-md rounded-xl bg-foreground px-4 py-3 text-center text-sm text-background shadow-lg"
          role="status"
        >
          {toast}
        </div>
      )}

      {editing && (
        <GuestForm guest={editing.guest} event={event} onSave={save} onDelete={remove} onClose={() => setEditing(null)} />
      )}
      {importing && (
        <ImportPanel
          existingNames={(rows ?? []).map((g) => g.name.toLowerCase())}
          onImport={doImport}
          onClose={() => setImporting(false)}
        />
      )}
    </div>
  );
}
