import { detectStrip } from './detect';
import type { Rect } from './image';
import { readTiles, scaleStrip, type Reading } from './read';
import { findSelectedSlot, readStackCount } from './stack';
import { readPlant, stripPitch, titleArea, type PlantRead } from './title';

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
  /** Which plant, from the item name above the genes. */
  plant: PlantRead;
  /** Stack size in the clicked slot, or null if there is no clicked slot to read. */
  count: number | null;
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
  private part = makeCanvas(1, 1);
  private partCtx = ctx2d(this.part);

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
    const detImg = this.detCtx.getImageData(0, 0, dw, dh);
    const strip = detectStrip(detImg);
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
    const reading = readTiles(this.cropCtx.getImageData(0, 0, cw, ch), local);
    if (!reading) return { reading, crop: this.crop, plant: { found: false, plant: null }, count: null };

    const pitch = stripPitch(full);
    const title = this.cut(source, titleArea(full), width, height);
    const plant = title ? readPlant(title.img, title.rect, pitch) : { found: false, plant: null };
    // The clicked slot is found on the small copy, and its number read at full resolution.
    const slot = findSelectedSlot(detImg, stripPitch(strip));
    const corner = slot && this.cut(source, { x: slot.x / k, y: slot.y / k, w: slot.w / k, h: slot.h / k }, width, height);
    const count = corner ? readStackCount(corner.img, corner.rect, pitch) : null;
    return { reading, crop: this.crop, plant, count };
  }

  /** Copy `rect` of the frame at full resolution; returns it with `rect` in the copy's coordinates. */
  private cut(source: CanvasImageSource, rect: Rect, width: number, height: number): { img: ImageData; rect: Rect } | null {
    const x0 = Math.max(0, Math.floor(rect.x));
    const y0 = Math.max(0, Math.floor(rect.y));
    const w = Math.min(width, Math.ceil(rect.x + rect.w)) - x0;
    const h = Math.min(height, Math.ceil(rect.y + rect.h)) - y0;
    if (w < 6 || h < 6) return null;
    if (this.part.width !== w || this.part.height !== h) {
      this.part.width = w;
      this.part.height = h;
    }
    this.partCtx.drawImage(source, x0, y0, w, h, 0, 0, w, h);
    return { img: this.partCtx.getImageData(0, 0, w, h), rect: { ...rect, x: rect.x - x0, y: rect.y - y0 } };
  }
}
