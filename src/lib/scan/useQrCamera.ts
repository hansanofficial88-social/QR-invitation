"use client";
// Hook kamera + pembaca QR untuk /scan.
// * Kamera belakang (facingMode environment), langsung dicoba saat halaman dibuka.
// * Kamera dimatikan saat komponen dilepas (pindah halaman), saat tab/aplikasi
//   disembunyikan, dan saat pagehide (iOS bfcache). Dinyalakan lagi saat terlihat.
import { useCallback, useEffect, useRef, useState } from "react";
import { createDecoder, type QrDecoder } from "./decoder";

export type CameraStatus = "idle" | "starting" | "on" | "denied" | "unsupported" | "error";

const INTERVAL_NATIVE = 120;
const INTERVAL_JSQR = 200;

export function useQrCamera(onText: (text: string) => void) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const decoderRef = useRef<QrDecoder | null>(null);
  const wantOnRef = useRef(true); // panitia ingin kamera menyala (tidak mematikan manual)
  const onTextRef = useRef(onText);
  const startingRef = useRef(false);
  // Naik setiap kamera dimatikan/dinyalakan. Tick dan start lama yang masih
  // menunggu (await) melihat angkanya sudah berubah lalu berhenti, jadi tidak
  // ada dua loop pembaca berjalan bersamaan.
  const genRef = useRef(0);
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [engine, setEngine] = useState<QrDecoder["engine"] | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  const getDecoder = useCallback(async () => {
    decoderRef.current ??= await createDecoder();
    setEngine(decoderRef.current.engine);
    return decoderRef.current;
  }, []);

  const stopTracks = useCallback(() => {
    genRef.current++;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    const v = videoRef.current;
    if (v) v.srcObject = null;
  }, []);

  const loop = useCallback(() => {
    const gen = genRef.current;
    const tick = async () => {
      const v = videoRef.current;
      const dec = decoderRef.current;
      if (gen !== genRef.current || !streamRef.current || !v || !dec) return;
      try {
        if (v.readyState >= 2) {
          const text = await dec.fromVideo(v);
          if (text && gen === genRef.current) onTextRef.current(text);
        }
      } catch {
        /* frame gagal dibaca: lanjut ke frame berikutnya */
      }
      if (gen === genRef.current && streamRef.current) {
        timerRef.current = setTimeout(tick, dec.engine === "native" ? INTERVAL_NATIVE : INTERVAL_JSQR);
      }
    };
    void tick();
  }, []);

  const start = useCallback(async () => {
    wantOnRef.current = true;
    if (streamRef.current || startingRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("unsupported");
      setMessage(
        window.isSecureContext
          ? "Browser ini tidak mendukung kamera. Pakai ketik kode atau foto QR."
          : "Kamera butuh HTTPS. Buka lewat alamat https:// (lihat docs/M4-uji-hp.md).",
      );
      return;
    }
    setStatus("starting");
    startingRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      // Halaman sudah ditinggal / kamera dimatikan selagi menunggu izin.
      if (!wantOnRef.current || document.hidden) {
        stream.getTracks().forEach((t) => t.stop());
        setStatus("idle");
        return;
      }
      streamRef.current = stream;
      const gen = genRef.current;
      // Kamera putus di tengah jalan (dipakai aplikasi lain, izin dicabut):
      // jangan biarkan layar membeku dengan status "on".
      stream.getVideoTracks().forEach((t) =>
        t.addEventListener("ended", () => {
          if (streamRef.current !== stream) return;
          stopTracks();
          setStatus("error");
          setMessage("Kamera terputus. Ketuk Nyalakan kamera untuk mencoba lagi.");
        }),
      );
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        await v.play().catch(() => {});
      }
      await getDecoder();
      // Dimatikan / halaman disembunyikan selagi menunggu play() atau decoder.
      if (gen !== genRef.current || streamRef.current !== stream) return;
      setStatus("on");
      setMessage("");
      loop();
    } catch (e) {
      const name = (e as DOMException)?.name;
      if (name === "NotAllowedError" || name === "SecurityError") {
        setStatus("denied");
        setMessage("Izin kamera ditolak. Izinkan kamera di pengaturan browser, lalu ketuk Nyalakan kamera.");
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setStatus("unsupported");
        setMessage("Kamera tidak ditemukan. Pakai ketik kode atau foto QR.");
      } else {
        setStatus("error");
        setMessage("Kamera gagal dinyalakan. Ketuk Nyalakan kamera untuk mencoba lagi.");
      }
    } finally {
      startingRef.current = false;
    }
  }, [getDecoder, loop, stopTracks]);

  const stop = useCallback(() => {
    wantOnRef.current = false;
    stopTracks();
    setStatus("idle");
  }, [stopTracks]);

  useEffect(() => {
    // Mulai otomatis. setTimeout supaya setState tidak terjadi sinkron di dalam efek.
    const t = setTimeout(() => void start(), 0);
    const onVisibility = () => {
      if (document.hidden) {
        stopTracks();
        setStatus("idle");
      } else if (wantOnRef.current) {
        void start();
      }
    };
    const onPageHide = () => {
      stopTracks();
      setStatus("idle");
    };
    // Kembali lewat tombol back (bfcache, terutama iOS): nyalakan lagi.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && wantOnRef.current && !document.hidden) void start();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      clearTimeout(t);
      wantOnRef.current = false;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      stopTracks(); // keluar dari /scan: kamera mati
    };
  }, [start, stopTracks]);

  const decodeFile = useCallback(
    async (file: Blob) => (await getDecoder()).fromFile(file),
    [getDecoder],
  );

  return { videoRef, status, engine, message, start, stop, decodeFile };
}
