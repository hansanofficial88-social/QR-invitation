"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  isValidEmail,
  isValidOtp,
  loginErrorMessage,
  normalizeEmail,
  normalizeOtp,
} from "@/lib/login";

type Step = "email" | "kode";

const input =
  "min-h-12 w-full rounded-xl border-2 border-line bg-background px-4 text-base focus:border-accent";
const primary =
  "min-h-12 w-full rounded-xl bg-accent px-4 font-semibold text-white disabled:opacity-50";

export default function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    const clean = normalizeEmail(email);
    if (!isValidEmail(clean)) {
      setError("Tulis alamat email yang benar.");
      return;
    }
    setBusy(true);
    setError("");
    const { error } = await createClient().auth.signInWithOtp({
      email: clean,
      // Hanya panitia yang sudah didaftarkan admin yang bisa masuk.
      options: { shouldCreateUser: false },
    });
    setBusy(false);
    if (error) {
      setError(loginErrorMessage(error));
      return;
    }
    setEmail(clean);
    setStep("kode");
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    const clean = normalizeOtp(code);
    if (!isValidOtp(clean)) {
      setError("Kode terdiri dari 6 angka.");
      return;
    }
    setBusy(true);
    setError("");
    const { error } = await createClient().auth.verifyOtp({ email, token: clean, type: "email" });
    if (error) {
      setBusy(false);
      setError(loginErrorMessage(error));
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 py-8">
      <div>
        <p className="text-sm text-muted">Check-in tamu undangan</p>
        <h1 className="font-display text-5xl leading-none font-extrabold text-accent-ink">Masuk panitia</h1>
      </div>

      {step === "email" ? (
        <form onSubmit={sendCode} className="flex flex-col gap-3" noValidate>
          <label htmlFor="email" className="font-semibold">
            Email panitia
          </label>
          <input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@contoh.com"
            className={input}
          />
          <button type="submit" disabled={busy} className={primary}>
            {busy ? "Mengirim…" : "Kirim kode masuk"}
          </button>
          <p className="text-sm text-muted">Kode 6 angka dikirim ke email ini.</p>
        </form>
      ) : (
        <form onSubmit={verify} className="flex flex-col gap-3" noValidate>
          <label htmlFor="kode" className="font-semibold">
            Kode dari email
          </label>
          <p className="text-sm text-muted">
            Dikirim ke <b className="text-foreground">{email}</b>
          </p>
          <input
            id="kode"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={7}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="123456"
            className={`${input} text-center font-display text-3xl tracking-[0.4em]`}
          />
          <button type="submit" disabled={busy} className={primary}>
            {busy ? "Memeriksa…" : "Masuk"}
          </button>
          <button
            type="button"
            onClick={() => {
              setStep("email");
              setCode("");
              setError("");
            }}
            className="min-h-11 text-sm font-semibold text-muted underline"
          >
            Ganti email / kirim ulang kode
          </button>
        </form>
      )}

      <p role="alert" aria-live="polite" className="min-h-6 font-semibold text-danger">
        {error}
      </p>
    </div>
  );
}
