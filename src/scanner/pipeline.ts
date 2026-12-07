import { detectStrip } from './detect';
import { readTiles, scaleStrip, type Reading } from './read';

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: AnyCanvas): Ctx {
  const ctx = c.getContext('2d', { willReadFrequently: true }) as Ctx | null;
  if (!ctx) throw new Error('2D canvas is not available');
  return ctx;
}

export interface FrameRead {
  reading: Reading | null;
  /** Canvas holding the cropped gene strip, for a preview. */
  crop: AnyCanvas;
}

/**
 * Reads one video frame: finds the strip on a downscaled copy (fast), then
 * reads the letters from a full-resolution crop around it (accurate).
 */
export class FrameReader {
  private det = makeCanvas(1, 1);
  private detCtx = ctx2d(this.det);
  private crop = makeCanvas(1, 1);
  private cropCtx = ctx2d(this.crop);

  constructor(private maxDetectWidth = 1920) {}

  read(source: CanvasImageSource, width: number, height: number): FrameRead | null {
    if (!width || !height) return null;
    const k = Math.min(1, this.maxDetectWidth / width);
    const dw = Math.round(width * k);
    const dh = Math.round(height * k);
    if (this.det.width !== dw || this.det.height !== dh) {
      this.det.width = dw;
      this.det.height = dh;
    }
    this.detCtx.drawImage(source, 0, 0, dw, dh);
    const strip = detectStrip(this.detCtx.getImageData(0, 0, dw, dh));
    if (!strip) return null;

    const full = scaleStrip(strip, 1 / k);
    const pad = full.box.h * 0.5;
    const x0 = Math.max(0, Math.floor(full.box.x - pad));
    const y0 = Math.max(0, Math.floor(full.box.y - pad));
    const cw = Math.min(width - x0, Math.ceil(full.box.w + 2 * pad));
    const ch = Math.min(height - y0, Math.ceil(full.box.h + 2 * pad));
    this.crop.width = cw;
    this.crop.height = ch;
    this.cropCtx.drawImage(source, x0, y0, cw, ch, 0, 0, cw, ch);
    const local = scaleStrip(strip, 1 / k, x0, y0);
    return { reading: readTiles(this.cropCtx.getImageData(0, 0, cw, ch), local), crop: this.crop };
  }
}
