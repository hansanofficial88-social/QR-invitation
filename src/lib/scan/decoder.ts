// Pembaca QR: pakai BarcodeDetector bawaan browser (cepat di Android Chrome),
// cadangan jsQR untuk browser tanpa BarcodeDetector (iPhone Safari, Firefox).

type DetectorLike = { detect(src: CanvasImageSource | ImageBitmap): Promise<{ rawValue: string }[]> };
type JsQR = typeof import("jsqr").default;

export type QrDecoder = {
  engine: "native" | "jsqr";
  /** Baca satu frame dari video. null = tidak ada QR. */
  fromVideo(video: HTMLVideoElement): Promise<string | null>;
  /** Baca dari foto (input file). null = tidak ada QR. */
  fromFile(file: Blob): Promise<string | null>;
};

const MAX_SIDE_VIDEO = 640; // cukup untuk QR di bingkai bidik, hemat CPU
const MAX_SIDE_PHOTO = 1280;

async function nativeDetector(): Promise<DetectorLike | null> {
  const BD = (globalThis as unknown as {
    BarcodeDetector?: {
      new (o: { formats: string[] }): DetectorLike;
      getSupportedFormats?: () => Promise<string[]>;
    };
  }).BarcodeDetector;
  if (!BD) return null;
  try {
    const formats = (await BD.getSupportedFormats?.()) ?? ["qr_code"];
    if (!formats.includes("qr_code")) return null;
    return new BD({ formats: ["qr_code"] });
  } catch {
    return null;
  }
}

function makeCanvas() {
  const canvas = document.createElement("canvas");
  const cx = canvas.getContext("2d", { willReadFrequently: true });
  if (!cx) throw new Error("Canvas tidak tersedia");
  return { canvas, cx };
}

function fit(w: number, h: number, max: number) {
  const s = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) };
}

export async function createDecoder(): Promise<QrDecoder> {
  const native = await nativeDetector();
  let jsqr: JsQR | null = null;
  const loadJsqr = async () => (jsqr ??= (await import("jsqr")).default);
  const { canvas, cx } = makeCanvas();

  const readCanvas = async (w: number, h: number, invert: boolean) => {
    const decode = await loadJsqr();
    const img = cx.getImageData(0, 0, w, h);
    return decode(img.data, w, h, { inversionAttempts: invert ? "attemptBoth" : "dontInvert" })?.data ?? null;
  };

  const fromFile = async (file: Blob) => {
    const bmp = await createImageBitmap(file);
    try {
      if (native) {
        const r = await native.detect(bmp).catch(() => []);
        if (r[0]?.rawValue) return r[0].rawValue;
      }
      const { w, h } = fit(bmp.width, bmp.height, MAX_SIDE_PHOTO);
      canvas.width = w;
      canvas.height = h;
      cx.drawImage(bmp, 0, 0, w, h);
      return await readCanvas(w, h, true);
    } finally {
      bmp.close();
    }
  };

  if (native) {
    return {
      engine: "native",
      async fromVideo(video) {
        const r = await native.detect(video);
        return r[0]?.rawValue ?? null;
      },
      fromFile,
    };
  }

  await loadJsqr();
  return {
    engine: "jsqr",
    async fromVideo(video) {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return null;
      // Ambil kotak tengah saja: itu yang terlihat di layar (object-cover,
      // wadah persegi) dan tempat bingkai bidik. Resolusi QR jadi hampir dua
      // kali lipat dibanding memperkecil seluruh frame 16:9 ke 640 px.
      const side = Math.min(vw, vh);
      const d = Math.min(side, MAX_SIDE_VIDEO);
      if (canvas.width !== d) canvas.width = d;
      if (canvas.height !== d) canvas.height = d;
      cx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, d, d);
      return readCanvas(d, d, false);
    },
    fromFile,
  };
}
