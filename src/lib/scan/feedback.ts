// Umpan balik bunyi dan getar. Bunyi lewat WebAudio (tanpa file audio).
// iPhone Safari baru mengizinkan audio setelah ada sentuhan: panggil unlockAudio()
// dari handler klik/tap pertama.

export type Feedback = "detect" | "ok" | "warn" | "error";

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    return ctx;
  } catch {
    return null;
  }
}

export function unlockAudio() {
  const a = audio();
  if (a && a.state === "suspended") void a.resume();
}

function tone(a: AudioContext, freq: number, start: number, dur: number) {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = "sine";
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.12, a.currentTime + start);
  g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + start + dur);
  o.connect(g).connect(a.destination);
  o.start(a.currentTime + start);
  o.stop(a.currentTime + start + dur + 0.02);
}

const PATTERNS: Record<Feedback, { tones: [number, number, number][]; vibrate: number[] }> = {
  detect: { tones: [[1200, 0, 0.06]], vibrate: [30] },
  ok: { tones: [[880, 0, 0.1], [1320, 0.1, 0.14]], vibrate: [60] },
  warn: { tones: [[660, 0, 0.12], [660, 0.18, 0.12]], vibrate: [80, 60, 80] },
  error: { tones: [[220, 0, 0.35]], vibrate: [250] },
};

export function feedback(kind: Feedback) {
  const p = PATTERNS[kind];
  try {
    navigator.vibrate?.(p.vibrate);
  } catch {
    /* iOS tidak mendukung vibrate */
  }
  const a = audio();
  if (!a) return;
  if (a.state === "suspended") void a.resume();
  for (const [f, s, d] of p.tones) tone(a, f, s, d);
}
