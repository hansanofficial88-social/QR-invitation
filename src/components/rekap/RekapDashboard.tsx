"use client";
import { useDeferredValue, useMemo, useState } from "react";
import {
  computeTotals,
  filterOptions,
  filterRows,
  formatTimeWIB,
  guestState,
  sortRows,
  STATUS_LABEL,
  summarizeByCategory,
  summarizeByTable,
  tableLabels,
  type GuestState,
  type GuestStatusRow,
  type RekapFilter,
  type SortKey,
} from "@/lib/rekap";
import { downloadCsv, rekapCsv, rekapFilename, type Delimiter } from "@/lib/csv";
import { useRekapData, type LiveState } from "./useRekapData";

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

const STATE_STYLE: Record<GuestState, string> = {
  belum: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
  sebagian: "bg-sky-100 text-sky-900 dark:bg-sky-900/50 dark:text-sky-100",
  hadir: "bg-emerald-100 text-emerald-900 dark:bg-emerald-900/50 dark:text-emerald-100",
  lebih: "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100",
  walkin: "bg-violet-100 text-violet-900 dark:bg-violet-900/50 dark:text-violet-100",
};

function LiveBadge({ live, updatedAt }: { live: LiveState; updatedAt: Date | null }) {
  const label = live === "live" ? "Langsung" : live === "offline" ? "Terputus, mencoba lagi" : "Menyambung";
  const dot = live === "live" ? "bg-emerald-500" : live === "offline" ? "bg-red-500" : "bg-amber-500";
  return (
    <p className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400" role="status" aria-live="polite">
      <span className={`inline-block h-2.5 w-2.5 rounded-full ${dot} ${live === "live" ? "animate-pulse" : ""}`} />
      {label}
      {updatedAt && (
        <span className="tabular-nums">
          · diperbarui {updatedAt.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
        </span>
      )}
    </p>
  );
}

function StatCard({ label, value, total, sub }: { label: string; value: number; total?: number; sub?: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums" data-testid={`stat-${label}`}>
        {value}
        {total !== undefined && <span className="text-xl font-semibold text-zinc-500 dark:text-zinc-400"> / {total}</span>}
      </p>
      {total !== undefined && (
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800" aria-hidden>
          <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.min(pct(value, total), 100)}%` }} />
        </div>
      )}
      {sub && <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400">{sub}</p>}
    </div>
  );
}

function Summary({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-4 py-3 font-semibold">
        {title}
        <span className="text-zinc-500 dark:text-zinc-400 transition-transform group-open:rotate-180" aria-hidden>▾</span>
      </summary>
      <div className="overflow-x-auto border-t border-zinc-200 dark:border-zinc-800">{children}</div>
    </details>
  );
}

const th = "px-3 py-2 text-left font-semibold whitespace-nowrap";
const td = "px-3 py-2 whitespace-nowrap tabular-nums";

const SORTS: { key: SortKey; label: string }[] = [
  { key: "first_in_at", label: "Jam masuk" },
  { key: "name", label: "Nama" },
  { key: "table", label: "Meja" },
  { key: "category", label: "Kategori" },
  { key: "pax", label: "Pax undangan" },
  { key: "pax_in", label: "Pax hadir" },
  { key: "status", label: "Status" },
];

const PAGE_SIZE = 100;

export default function RekapDashboard() {
  const { rows, event, error, live, updatedAt, reload } = useRekapData();
  const [filter, setFilter] = useState<RekapFilter>({ q: "", status: "semua", category: "semua", table: "semua" });
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "first_in_at", dir: "desc" });
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [delimiter, setDelimiter] = useState<Delimiter>(";");
  const q = useDeferredValue(filter.q);

  const all = useMemo(() => rows ?? [], [rows]);
  const totals = useMemo(() => computeTotals(all), [all]);
  const byCategory = useMemo(() => summarizeByCategory(all), [all]);
  const byTable = useMemo(() => summarizeByTable(all), [all]);
  const options = useMemo(() => filterOptions(all), [all]);
  const visible = useMemo(() => {
    const f = filterRows(all, { ...filter, q });
    // Urut jam masuk turun: yang terbaru di atas, yang belum datang tetap di bawah.
    if (sort.key === "first_in_at" && sort.dir === "desc") {
      const came = sortRows(f.filter((g) => g.first_in_at), "first_in_at", "desc");
      return [...came, ...sortRows(f.filter((g) => !g.first_in_at), "name")];
    }
    return sortRows(f, sort.key, sort.dir);
  }, [all, filter, q, sort]);

  const set = (patch: Partial<RekapFilter>) => {
    setFilter((f) => ({ ...f, ...patch }));
    setLimit(PAGE_SIZE);
  };
  const filtered = visible.length !== all.length;

  const exportCsv = () => downloadCsv(rekapFilename(event?.name), rekapCsv(visible, delimiter));

  if (rows === null && !error) {
    return <p className="p-4 text-zinc-600 dark:text-zinc-400" role="status">Memuat rekap…</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {event && <h2 className="text-lg font-bold leading-tight">{event.name}</h2>}
          <LiveBadge live={live} updatedAt={updatedAt} />
        </div>
        <button
          type="button"
          onClick={() => void reload()}
          className="min-h-11 rounded-xl border border-zinc-300 px-4 text-sm font-medium dark:border-zinc-700"
        >
          Segarkan
        </button>
      </div>

      {error && (
        <p className="rounded-xl bg-red-100 p-3 text-sm text-red-900 dark:bg-red-950 dark:text-red-100" role="alert">
          Gagal memuat data: {error}
        </p>
      )}

      <section aria-label="Angka ringkasan" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Pax hadir"
          value={totals.pax.present}
          total={totals.pax.invited}
          sub={`${pct(totals.pax.present, totals.pax.invited)}% dari undangan${totals.pax.overQuota ? ` · ${totals.pax.overQuota} lebih dari jatah` : ""}`}
        />
        <StatCard
          label="Reservasi check-in"
          value={totals.reservasi.checkedIn}
          total={totals.reservasi.total}
          sub={`${totals.reservasi.total - totals.reservasi.checkedIn} belum datang`}
        />
        <StatCard
          label="Meja terisi"
          value={totals.meja.filled}
          total={totals.meja.booked}
          sub={`${Math.max(totals.meja.booked - totals.meja.filled, 0)} meja masih kosong`}
        />
        <StatCard
          label="Walk-in"
          value={totals.walkin.pax}
          sub={`pax dari ${totals.walkin.count} walk-in · total di dalam ${totals.peopleInside} orang`}
        />
      </section>

      <div className="grid gap-3 lg:grid-cols-2">
        <Summary title={`Per kategori (${byCategory.length})`}>
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50">
              <tr>
                <th className={th}>Kategori</th>
                <th className={`${th} text-right`}>Reservasi</th>
                <th className={`${th} text-right`}>Pax hadir</th>
              </tr>
            </thead>
            <tbody>
              {byCategory.map((c) => (
                <tr key={c.key} className="border-t border-zinc-100 dark:border-zinc-800">
                  <td className={td}>
                    <button type="button" className="inline-flex min-h-11 min-w-11 items-center text-left underline-offset-2 hover:underline" onClick={() => set({ category: c.key })}>
                      {c.key}
                    </button>
                  </td>
                  <td className={`${td} text-right`}>{c.checkedIn} / {c.reservasi}</td>
                  <td className={`${td} text-right`}>
                    {c.paxPresent}
                    {c.paxInvited > 0 && <> / {c.paxInvited}</>}
                  </td>
                </tr>
              ))}
              {byCategory.length === 0 && (
                <tr><td colSpan={3} className="px-3 py-4 text-zinc-500 dark:text-zinc-400">Belum ada data.</td></tr>
              )}
            </tbody>
          </table>
        </Summary>

        <Summary title={`Per meja (${byTable.filter((t) => t.filled).length} terisi dari ${byTable.length})`}>
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50">
              <tr>
                <th className={th}>Meja</th>
                <th className={th}>Tamu</th>
                <th className={`${th} text-right`}>Pax hadir</th>
              </tr>
            </thead>
            <tbody>
              {byTable.map((t) => (
                <tr key={t.key} className="border-t border-zinc-100 align-top dark:border-zinc-800">
                  <td className={td}>
                    <button type="button" className="flex min-h-11 min-w-11 items-center gap-2 underline-offset-2 hover:underline" onClick={() => set({ table: t.key })}>
                      <span className={`h-2.5 w-2.5 rounded-full ${t.filled ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-600"}`} aria-hidden />
                      {t.key}
                      <span className="sr-only">{t.filled ? "terisi" : "kosong"}</span>
                    </button>
                  </td>
                  <td className="max-w-56 px-3 py-2 text-zinc-700 dark:text-zinc-300">{t.guests.join(", ")}</td>
                  <td className={`${td} text-right`}>
                    {t.paxPresent}
                    {t.paxInvited > 0 && <> / {t.paxInvited}</>}
                  </td>
                </tr>
              ))}
              {byTable.length === 0 && (
                <tr><td colSpan={3} className="px-3 py-4 text-zinc-500 dark:text-zinc-400">Belum ada data.</td></tr>
              )}
            </tbody>
          </table>
          <p className="px-3 py-2 text-xs text-zinc-500 dark:text-zinc-400">Reservasi dengan beberapa meja dihitung di setiap mejanya.</p>
        </Summary>
      </div>

      <section aria-label="Tabel rekap" className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <label className="sr-only" htmlFor="rekap-q">Cari</label>
          <input
            id="rekap-q"
            type="search"
            inputMode="search"
            placeholder="Cari nama, kode, atau meja"
            value={filter.q}
            onChange={(e) => set({ q: e.target.value })}
            className="min-h-11 flex-1 rounded-xl border border-zinc-300 bg-white px-3 text-base dark:border-zinc-700 dark:bg-zinc-900"
          />
          <div className="grid grid-cols-3 gap-2 sm:flex">
            <Select
              label="Status"
              value={filter.status ?? "semua"}
              onChange={(v) => set({ status: v as RekapFilter["status"] })}
              options={[
                ["semua", "Semua status"],
                ["datang", "Sudah datang"],
                ...(Object.keys(STATUS_LABEL) as GuestState[]).map((k) => [k, STATUS_LABEL[k]] as [string, string]),
              ]}
            />
            <Select
              label="Kategori"
              value={filter.category ?? "semua"}
              onChange={(v) => set({ category: v })}
              options={[["semua", "Semua kategori"], ...options.categories.map((c) => [c, c] as [string, string])]}
            />
            <Select
              label="Meja"
              value={filter.table ?? "semua"}
              onChange={(v) => set({ table: v })}
              options={[["semua", "Semua meja"], ...options.tables.map((t) => [t, t] as [string, string])]}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="text-zinc-600 dark:text-zinc-400" aria-live="polite">
            {visible.length} dari {all.length} baris
            {filtered && (
              <button
                type="button"
                className="ml-2 inline-flex min-h-11 min-w-11 items-center font-medium text-sky-700 underline dark:text-sky-400"
                onClick={() => set({ q: "", status: "semua", category: "semua", table: "semua" })}
              >
                Hapus filter
              </button>
            )}
          </p>
          <div className="flex items-center gap-2">
            <Select
              label="Urutkan"
              value={`${sort.key}:${sort.dir}`}
              onChange={(v) => {
                const [key, dir] = v.split(":") as [SortKey, "asc" | "desc"];
                setSort({ key, dir });
              }}
              options={SORTS.flatMap((s) => [
                [`${s.key}:${s.key === "first_in_at" ? "desc" : "asc"}`, `${s.label} ${s.key === "first_in_at" ? "(terbaru)" : "↑"}`],
                [`${s.key}:${s.key === "first_in_at" ? "asc" : "desc"}`, `${s.label} ${s.key === "first_in_at" ? "(terlama)" : "↓"}`],
              ] as [string, string][])}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900">
          <button
            type="button"
            onClick={exportCsv}
            disabled={visible.length === 0}
            className="min-h-11 rounded-xl bg-zinc-900 px-4 font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-zinc-900"
          >
            Ekspor CSV ({visible.length})
          </button>
          <Select
            label="Format CSV"
            value={delimiter}
            onChange={(v) => setDelimiter(v as Delimiter)}
            options={[
              [";", "Excel Indonesia (titik koma)"],
              [",", "Excel Inggris / Sheets (koma)"],
            ]}
          />
          {filtered && <p className="w-full text-xs text-zinc-500 dark:text-zinc-400">Ekspor hanya berisi baris yang sedang tampil (sesuai filter).</p>}
        </div>

        {/* HP: daftar kartu */}
        <ul className="flex flex-col gap-2 md:hidden">
          {visible.slice(0, limit).map((g) => (
            <li key={g.id} className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold leading-snug">{g.name}</p>
                <StateBadge g={g} />
              </div>
              <p className="mt-1 text-sm text-zinc-600 tabular-nums dark:text-zinc-400">
                <span className="font-mono">{g.code}</span>
                {tableLabels(g).length > 0 && <> · Meja {tableLabels(g).join(", ")}</>}
                {(g.category || g.is_walkin) && <> · {g.is_walkin ? "Walk-in" : g.category}</>}
              </p>
              <p className="mt-1 text-sm tabular-nums">
                <PaxText g={g} />
                {g.first_in_at && <span className="text-zinc-600 dark:text-zinc-400"> · masuk {formatTimeWIB(g.first_in_at)}</span>}
              </p>
            </li>
          ))}
        </ul>

        {/* Layar lebar: tabel */}
        <div className="hidden overflow-x-auto rounded-2xl border border-zinc-200 md:block dark:border-zinc-800">
          <table className="w-full text-sm">
            <thead className="bg-zinc-50 dark:bg-zinc-800/50">
              <tr>
                <th className={th}>Nama</th>
                <th className={th}>Kode</th>
                <th className={th}>Kategori</th>
                <th className={th}>Meja</th>
                <th className={`${th} text-right`}>Pax undangan</th>
                <th className={`${th} text-right`}>Pax hadir</th>
                <th className={th}>Jam masuk</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {visible.slice(0, limit).map((g) => (
                <tr key={g.id} className="border-t border-zinc-100 dark:border-zinc-800">
                  <td className="px-3 py-2 font-medium">{g.name}</td>
                  <td className={`${td} font-mono`}>{g.code}</td>
                  <td className={td}>{g.is_walkin ? "Walk-in" : g.category ?? "–"}</td>
                  <td className={td}>{tableLabels(g).join(", ") || "–"}</td>
                  <td className={`${td} text-right`}>{g.is_walkin ? "–" : g.pax}</td>
                  <td className={`${td} text-right font-semibold`}>{g.pax_in}</td>
                  <td className={td}>{formatTimeWIB(g.first_in_at) || "–"}</td>
                  <td className={td}><StateBadge g={g} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {visible.length === 0 && (
          <p className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
            {!event
              ? "Acara belum diatur. Admin bisa mengisinya di menu Pengaturan."
              : all.length === 0
                ? "Belum ada tamu. Tambahkan di menu Tamu."
                : "Tidak ada yang cocok dengan pencarian atau filter."}
          </p>
        )}
        {visible.length > limit && (
          <button
            type="button"
            onClick={() => setLimit((l) => l + PAGE_SIZE)}
            className="min-h-11 rounded-xl border border-zinc-300 font-medium dark:border-zinc-700"
          >
            Tampilkan {Math.min(PAGE_SIZE, visible.length - limit)} lagi
          </button>
        )}
      </section>
    </div>
  );
}

function StateBadge({ g }: { g: GuestStatusRow }) {
  const s = guestState(g);
  return <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${STATE_STYLE[s]}`}>{STATUS_LABEL[s]}</span>;
}

function PaxText({ g }: { g: GuestStatusRow }) {
  if (g.is_walkin) return <>{g.pax_in} pax</>;
  return (
    <>
      <span className="font-semibold">{g.pax_in}</span> / {g.pax} pax
    </>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="flex min-w-0 flex-col">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full min-w-0 truncate rounded-xl border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
      >
        {options.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
    </label>
  );
}
