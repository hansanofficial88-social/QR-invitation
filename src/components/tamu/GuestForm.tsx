"use client";

import { ui } from "./ui";
import { useState, type FormEvent } from "react";
import type { GuestStatusRow } from "@/lib/rekap";
import {
  KATEGORI_BAKU,
  toFields,
  validateGuest,
  type FieldKey,
  type GuestFields,
  type GuestInput,
} from "@/lib/tamu/validate";
import KartuQrActions from "@/components/qr/KartuQrActions";
import type { EventInfo } from "@/lib/tamu/api";
import { ConfirmDialog, Sheet } from "./Sheet";

const EMPTY: GuestFields = { nama: "", pax: "1", jumlah_meja: "1", nomor_meja: "", kategori: "", no_wa: "", keterangan: "" };

export function GuestForm({
  guest,
  event,
  onSave,
  onDelete,
  onClose,
}: {
  /** null = tambah tamu baru */
  guest: GuestStatusRow | null;
  /** Untuk kartu QR (M3); null bila belum termuat. */
  event: EventInfo | null;
  onSave: (data: GuestInput) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}) {
  const [fields, setFields] = useState<GuestFields>(guest ? toFields(guest) : EMPTY);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [warnings, setWarnings] = useState<string[]>([]);
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const set = (k: FieldKey) => (e: { target: { value: string } }) => {
    setFields((f) => ({ ...f, [k]: e.target.value }));
    if (errors[k]) setErrors((x) => ({ ...x, [k]: undefined }));
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const v = validateGuest(fields);
    setErrors(v.errors);
    setWarnings(v.warnings);
    if (!v.data) return;
    setBusy(true);
    setServerError(null);
    try {
      await onSave(v.data);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  async function doDelete() {
    setBusy(true);
    setServerError(null);
    try {
      await onDelete();
    } catch (err) {
      setServerError(err instanceof Error ? err.message : String(err));
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  const field = (k: FieldKey, label: string, input: React.ReactNode, hint?: string) => (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {input}
      {errors[k] ? (
        <span className="mt-1 block text-sm text-danger" role="alert">
          {errors[k]}
        </span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-muted">{hint}</span>
      ) : null}
    </label>
  );
  // Keputusan pemilik (PRD 6.1): tamu yang sudah check-in tidak bisa dihapus.
  const sudahHadir = !!guest && guest.pax_in > 0;
  const cls = (k: FieldKey) => `${ui.input} ${errors[k] ? "border-red-500 ring-1 ring-red-500" : ""}`;

  return (
    <>
      <Sheet
        title={guest ? "Edit tamu" : "Tambah tamu"}
        onClose={onClose}
        footer={
          <div className="flex gap-2">
            {guest && !sudahHadir && (
              <button type="button" onClick={() => setConfirmDelete(true)} disabled={busy} className={`${ui.dangerOutline}`}>
                Hapus
              </button>
            )}
            <button type="submit" form="guest-form" disabled={busy} className={`${ui.primary} flex-1`}>
              {busy ? "Menyimpan…" : guest ? "Simpan perubahan" : "Simpan tamu"}
            </button>
          </div>
        }
      >
        <form id="guest-form" onSubmit={submit} noValidate className="space-y-4">
          {guest && (
            <p className="rounded-lg bg-soft px-3 py-2 text-sm">
              Kode undangan: <span className="font-mono text-base font-semibold tracking-widest">{guest.code}</span>
              <span className="block text-xs text-muted">Kode tidak berubah saat data diedit.</span>
            </p>
          )}
          {guest && event && (
            <div data-testid="kartu-qr">
              <KartuQrActions guest={guest} event={event} />
            </div>
          )}
          {field("nama", "Nama tamu / rombongan *", <input className={cls("nama")} value={fields.nama} onChange={set("nama")} autoComplete="off" name="nama" />)}
          <div className="grid grid-cols-2 gap-3">
            {field("pax", "Pax *", <input className={cls("pax")} value={fields.pax} onChange={set("pax")} inputMode="numeric" name="pax" />)}
            {field("jumlah_meja", "Jumlah meja", <input className={cls("jumlah_meja")} value={fields.jumlah_meja} onChange={set("jumlah_meja")} inputMode="numeric" name="jumlah_meja" />)}
          </div>
          {field(
            "nomor_meja",
            "Nomor meja",
            <input className={cls("nomor_meja")} value={fields.nomor_meja} onChange={set("nomor_meja")} placeholder="A3, A4" autoCapitalize="characters" name="nomor_meja" />,
            "Boleh lebih dari satu, pisahkan dengan koma.",
          )}
          {field(
            "kategori",
            "Kategori",
            <>
              <input className={cls("kategori")} value={fields.kategori} onChange={set("kategori")} list="kategori-list" name="kategori" />
              <datalist id="kategori-list">
                {KATEGORI_BAKU.map((k) => (
                  <option key={k} value={k} />
                ))}
              </datalist>
            </>,
          )}
          {field("no_wa", "No. WA", <input className={cls("no_wa")} value={fields.no_wa} onChange={set("no_wa")} inputMode="tel" placeholder="0812…" name="no_wa" />)}
          {field("keterangan", "Keterangan", <textarea className={cls("keterangan")} value={fields.keterangan} onChange={set("keterangan")} rows={2} name="keterangan" />)}
          {warnings.length > 0 && (
            <ul className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {warnings.map((w) => (
                <li key={w}>⚠ {w}</li>
              ))}
            </ul>
          )}
          {sudahHadir && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="tidak-bisa-hapus">
              Tamu ini sudah check-in {guest.pax_in} pax, jadi tidak bisa dihapus. Batalkan check-in-nya dulu kalau
              salah input.
            </p>
          )}
          {serverError && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
              {serverError}
            </p>
          )}
        </form>
      </Sheet>
      {confirmDelete && guest && (
        <ConfirmDialog
          title="Hapus tamu?"
          danger
          busy={busy}
          confirmLabel="Ya, hapus"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={doDelete}
          message={
            <>
              <p>
                <b>{guest.name}</b> ({guest.pax} pax, kode <span className="font-mono">{guest.code}</span>) akan dihapus.
                QR undangannya tidak berlaku lagi.
              </p>
              <p className="mt-3 text-sm text-muted">Tindakan ini tidak bisa dibatalkan.</p>
            </>
          }
        />
      )}
    </>
  );
}
