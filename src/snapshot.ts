import { faceBox } from './pose';
import type { Landmark } from './types';

export interface OutputOptions {
  /** Image MIME type. Default 'image/jpeg'. */
  type?: 'image/jpeg' | 'image/png' | 'image/webp';
  /** 0..1 for jpeg/webp. Default 0.92. */
  quality?: number;
  /** Also return a base64 data URL. Default false. */
  dataUrl?: boolean;
  /** 'full' frame (default) or 'face' crop. */
  crop?: 'full' | 'face';
  /** Extra space around the face crop, as a fraction of face size. Default 0.6. */
  facePadding?: number;
  /** Downscale so width <= maxWidth. */
  maxWidth?: number;
  /** Flip horizontally (selfie look). Default false = true-to-life. */
  mirror?: boolean;
}

export interface Snapshot {
  blob: Blob;
  dataUrl?: string;
  width: number;
  height: number;
}

type Src = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | ImageBitmap;

function srcSize(src: Src): { w: number; h: number } {
  if (typeof HTMLVideoElement !== 'undefined' && src instanceof HTMLVideoElement) {
    return { w: src.videoWidth, h: src.videoHeight };
  }
  if (typeof HTMLImageElement !== 'undefined' && src instanceof HTMLImageElement) {
    return { w: src.naturalWidth, h: src.naturalHeight };
  }
  return { w: (src as HTMLCanvasElement).width, h: (src as HTMLCanvasElement).height };
}

export async function takeSnapshot(
  src: Src,
  landmarks: Landmark[] | null,
  opts: OutputOptions = {},
): Promise<Snapshot> {
  const { w: W, h: H } = srcSize(src);
  let sx = 0, sy = 0, sw = W, sh = H;

  if (opts.crop === 'face' && landmarks?.length) {
    const b = faceBox(landmarks);
    const pad = opts.facePadding ?? 0.6;
    const size = Math.max(b.w * W, b.h * H) * (1 + pad);
    const cx = (b.x + b.w / 2) * W;
    const cy = (b.y + b.h / 2) * H;
    sw = Math.min(W, size);
    sh = Math.min(H, size);
    sx = Math.max(0, Math.min(W - sw, cx - sw / 2));
    sy = Math.max(0, Math.min(H - sh, cy - sh / 2));
  }

  const scale = opts.maxWidth && sw > opts.maxWidth ? opts.maxWidth / sw : 1;
  const outW = Math.round(sw * scale);
  const outH = Math.round(sh * scale);

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas not available');
  if (opts.mirror) {
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(src as CanvasImageSource, sx, sy, sw, sh, 0, 0, outW, outH);

  const type = opts.type ?? 'image/jpeg';
  const quality = opts.quality ?? 0.92;
  const blob = await new Promise<Blob>((resolve, reject) => {
    if (canvas.toBlob) {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), type, quality);
    } else {
      // very old WebViews
      fetch(canvas.toDataURL(type, quality)).then((r) => r.blob()).then(resolve, reject);
    }
  });
  const dataUrl = opts.dataUrl ? canvas.toDataURL(type, quality) : undefined;
  return { blob, dataUrl, width: outW, height: outH };
}
