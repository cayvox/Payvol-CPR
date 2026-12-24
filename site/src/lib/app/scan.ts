/**
 * Reading a request out of a picture or the camera, in this browser.
 *
 * The browser's own reader is used where there is one. Safari and Firefox have
 * none, so `jsqr` is loaded for them, and only when somebody scans.
 */
interface Detector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

let own: Detector | null | undefined;
async function ownReader(): Promise<Detector | null> {
  if (own !== undefined) return own;
  const Reader = (
    globalThis as unknown as {
      BarcodeDetector?: {
        new (o: { formats: string[] }): Detector;
        getSupportedFormats(): Promise<string[]>;
      };
    }
  ).BarcodeDetector;
  try {
    own =
      Reader !== undefined && (await Reader.getSupportedFormats()).includes('qr_code')
        ? new Reader({ formats: ['qr_code'] })
        : null;
  } catch {
    own = null;
  }
  return own;
}

/** What the code on this canvas says, or `null` when none can be read. */
async function readCanvas(canvas: HTMLCanvasElement): Promise<string | null> {
  try {
    const seen = await (await ownReader())?.detect(canvas);
    if (seen?.[0] !== undefined) return seen[0].rawValue;
  } catch {
    /* It gave up on this picture; the other reader may not. */
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx === null || canvas.width === 0) return null;
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { default: jsQR } = await import('jsqr');
  return jsQR(data, width, height)?.data ?? null;
}

function draw(
  canvas: HTMLCanvasElement,
  source: CanvasImageSource,
  w: number,
  h: number,
  longest: number,
): void {
  const scale = Math.min(1, longest / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx === null) return;
  /* A picture with a clear ground would otherwise be read on black. */
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
}

/** The code in a picture file. Two sizes, because a large photo often reads better smaller. */
export async function readPicture(file: Blob): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    for (const longest of [1600, 800]) {
      draw(canvas, img, img.naturalWidth || 1000, img.naturalHeight || 1000, longest);
      const said = await readCanvas(canvas);
      if (said !== null) return said;
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Whether this browser can offer a camera at all. */
export const hasCamera = (): boolean =>
  typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia !== undefined;

/**
 * Show the camera in `video` until a code is read or `stop` is called.
 * Rejects when the person or the browser refuses the camera.
 */
export async function watchCamera(
  video: HTMLVideoElement,
  found: (text: string) => void,
): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment', width: { ideal: 1280 } },
  });
  let on = true;
  const stop = (): void => {
    on = false;
    for (const track of stream.getTracks()) track.stop();
    video.srcObject = null;
  };
  video.srcObject = stream;
  await video.play().catch(() => undefined);
  const canvas = document.createElement('canvas');
  void (async () => {
    while (on) {
      if (video.videoWidth > 0) {
        draw(canvas, video, video.videoWidth, video.videoHeight, 1000);
        const said = await readCanvas(canvas);
        if (said !== null && on) {
          stop();
          found(said);
          return;
        }
      }
      await new Promise((r) => setTimeout(r, 180));
    }
  })();
  return stop;
}
