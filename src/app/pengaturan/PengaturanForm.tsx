"use client";
import { useActionState, useMemo, useState } from "react";
import { LIMITS, type EventSettings } from "@/lib/pengaturan";
import { DEFAULT_CARD_TEXT } from "@/lib/qr/format";
import CardPreview from "./CardPreview";
import { saveSettings, type SaveState } from "./actions";

const input =
  "min-h-11 w-full rounded-xl border border-zinc-300 bg-white px-3 text-base disabled:bg-zinc-100 disabled:text-zinc-600 aria-[invalid=true]:border-red-600 dark:border-zinc-700 dark:bg-zinc-900 dark:disabled:bg-zinc-800";

export default function PengaturanForm({
  initial,
  isNew,
  canEdit,
}: {
  initial: EventSettings;
  isNew: boolean;
  canEdit: boolean;
}) {
  const [state, action, pending] = useActionState<SaveState, FormData>(saveSettings, { status: "idle" });
  // Pratinjau kartu ikut berubah saat mengetik.
  const [draft, setDraft] = useState(initial);
  const err = state.errors ?? {};
  const previewEvent = useMemo(
    () => ({ name: draft.name, event_date: draft.event_date || null, venue: draft.venue, card_text: draft.card_text }),
    [draft],
  );
  const on = (k: keyof EventSettings) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDraft((d) => ({ ...d, [k]: e.target.value }));

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <form action={action} className="flex flex-1 flex-col gap-4" noValidate>
        {!canEdit && (
          <p className="rounded-xl bg-amber-100 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            Hanya admin yang bisa mengubah pengaturan. Anda bisa melihatnya saja.
          </p>
        )}
        {isNew && canEdit && (
          <p className="rounded-xl bg-sky-100 p-3 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-100">
            Belum ada acara. Isi data di bawah lalu simpan untuk membuatnya.
          </p>
        )}

        <fieldset disabled={!canEdit || pending} className="flex flex-col gap-4">
          <Field id="name" label="Nama acara" error={err.name} required>
            <input
              id="name" name="name" required maxLength={LIMITS.name} className={input}
              value={draft.name} onChange={on("name")} placeholder="Grand Opening …"
              aria-invalid={!!err.name} aria-describedby={err.name ? "name-err" : undefined}
            />
          </Field>
          <Field id="event_date" label="Tanggal" error={err.event_date}>
            <input
              id="event_date" name="event_date" type="date" className={input}
              value={draft.event_date ?? ""} onChange={on("event_date")}
              aria-invalid={!!err.event_date} aria-describedby={err.event_date ? "event_date-err" : undefined}
            />
          </Field>
          <Field id="venue" label="Lokasi" error={err.venue}>
            <input
              id="venue" name="venue" maxLength={LIMITS.venue} className={input}
              value={draft.venue ?? ""} onChange={on("venue")} placeholder="Nama tempat dan alamat singkat"
              aria-invalid={!!err.venue} aria-describedby={err.venue ? "venue-err" : undefined}
            />
          </Field>
          <Field
            id="card_text" label="Teks pada kartu QR" error={err.card_text}
            hint={`Instruksi singkat di kartu undangan. ${(draft.card_text ?? "").length}/${LIMITS.card_text}`}
          >
            <textarea
              id="card_text" name="card_text" rows={3} maxLength={LIMITS.card_text}
              className={`${input} py-2`} value={draft.card_text ?? ""} onChange={on("card_text")}
              placeholder={`Kosongkan untuk memakai teks bawaan: "${DEFAULT_CARD_TEXT}"`}
              aria-invalid={!!err.card_text} aria-describedby={`card_text-hint${err.card_text ? " card_text-err" : ""}`}
            />
          </Field>
        </fieldset>

        {canEdit && (
          <button
            type="submit"
            disabled={pending}
            className="min-h-12 rounded-xl bg-zinc-900 px-5 text-base font-semibold text-white disabled:opacity-60 dark:bg-white dark:text-zinc-900"
          >
            {pending ? "Menyimpan…" : "Simpan"}
          </button>
        )}
        <p
          role={state.status === "error" ? "alert" : "status"}
          className={state.status === "error" ? "text-sm font-medium text-red-700 dark:text-red-400" : "text-sm font-medium text-emerald-700 dark:text-emerald-400"}
        >
          {state.status !== "idle" ? state.message : ""}
        </p>
      </form>

      <aside aria-label="Pratinjau kartu QR" className="lg:w-72">
        <p className="mb-2 text-sm font-medium text-zinc-600 dark:text-zinc-400">Pratinjau kartu</p>
        <CardPreview event={previewEvent} />
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          Digambar dengan pembuat kartu yang sama seperti unduhan dan lembar cetak, memakai tamu contoh. QR-nya tidak berlaku.
        </p>
      </aside>
    </div>
  );
}

function Field({
  id, label, error, hint, required, children,
}: {
  id: string; label: string; error?: string; hint?: string; required?: boolean; children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
        {required && <span className="text-red-700 dark:text-red-400"> *</span>}
      </label>
      {children}
      {hint && <p id={`${id}-hint`} className="text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>}
      {error && <p id={`${id}-err`} className="text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
