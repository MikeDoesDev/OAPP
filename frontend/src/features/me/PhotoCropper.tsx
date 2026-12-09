import {useEffect, useRef, useState, type KeyboardEvent, type PointerEvent} from 'react';
import {Minus, Plus, RotateCcw} from 'lucide-react';
import {Sheet} from '@/components/Dialog';
import {Button} from '@/components/ui/button';

/** Where the square crop sits in the photo: its center in photo pixels, and how far in it is zoomed (1 = the whole short side). */
export type Crop = {cx: number; cy: number; zoom: number};

const MAX_ZOOM = 4;
const OUTPUT = 1024;

/** Side of the crop square in photo pixels. */
export const cropSide = (w: number, h: number, zoom: number) => Math.min(w, h) / zoom;

/** Keeps the crop square inside the photo and the zoom within range. */
export function clampCrop(crop: Crop, w: number, h: number): Crop {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, crop.zoom));
  const half = cropSide(w, h, zoom) / 2;
  return {zoom, cx: Math.min(w - half, Math.max(half, crop.cx)), cy: Math.min(h - half, Math.max(half, crop.cy))};
}

export const centeredCrop = (w: number, h: number): Crop => ({cx: w / 2, cy: h / 2, zoom: 1});

/** The photo, cropped and scaled, as it appears in a square of `size` pixels. */
function CropImage({src, w, h, crop, size}: {src: string; w: number; h: number; crop: Crop; size: number}) {
  const scale = size / cropSide(w, h, crop.zoom);
  return (
    <img
      src={src}
      alt=""
      draggable={false}
      style={{position: 'absolute', width: w * scale, height: h * scale, maxWidth: 'none', left: size / 2 - crop.cx * scale, top: size / 2 - crop.cy * scale}}
    />
  );
}

/**
 * Choose the square part of a photo to use as your profile picture, before anything is uploaded.
 * Drag or use the arrow keys to move, and the slider, buttons or +/- keys to zoom.
 * Sends a JPEG of the chosen square; the server makes the final 512 px picture.
 */
export function PhotoCropper({file, onCancel, onSave}: {file: File; onCancel: () => void; onSave: (jpeg: Blob) => Promise<void>}) {
  const [src, setSrc] = useState('');
  const [size, setSize] = useState<{w: number; h: number} | null>(null);
  const [crop, setCrop] = useState<Crop | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState(280);
  const image = useRef<HTMLImageElement | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{x: number; y: number} | null>(null);

  useEffect(() => {
    let cancelled = false;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      image.current = img;
      setError('');
      setSize({w: img.naturalWidth, h: img.naturalHeight});
      setCrop(centeredCrop(img.naturalWidth, img.naturalHeight));
      setSrc(url);
    };
    img.onerror = () => {
      if (!cancelled) setError("That file couldn't be opened as a photo. Choose a JPEG or PNG.");
    };
    img.src = url;
    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setView(Math.round(el.getBoundingClientRect().width) || 280);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [src]);

  const update = (next: (c: Crop) => Crop) => setCrop((c) => (c && size ? clampCrop(next(c), size.w, size.h) : c));
  const zoomBy = (factor: number) => update((c) => ({...c, zoom: c.zoom * factor}));
  const moveBy = (dx: number, dy: number) =>
    update((c) => {
      const step = size ? cropSide(size.w, size.h, c.zoom) * 0.04 : 0;
      return {...c, cx: c.cx + dx * step, cy: c.cy + dy * step};
    });

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {x: e.clientX, y: e.clientY};
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current || !size) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    drag.current = {x: e.clientX, y: e.clientY};
    update((c) => {
      const scale = view / cropSide(size.w, size.h, c.zoom);
      return {...c, cx: c.cx - dx / scale, cy: c.cy - dy / scale};
    });
  }
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, [number, number]> = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
    const move = moves[e.key];
    if (move) moveBy(...move);
    else if (e.key === '+' || e.key === '=') zoomBy(1.1);
    else if (e.key === '-' || e.key === '_') zoomBy(1 / 1.1);
    else return;
    e.preventDefault();
  }

  async function save() {
    if (!image.current || !size || !crop) return;
    setSaving(true);
    setError('');
    try {
      const side = cropSide(size.w, size.h, crop.zoom);
      const out = Math.min(OUTPUT, Math.round(side));
      const canvas = document.createElement('canvas');
      canvas.width = out;
      canvas.height = out;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error("Your browser couldn't prepare the photo.");
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out, out);
      ctx.drawImage(image.current, crop.cx - side / 2, crop.cy - side / 2, side, side, 0, 0, out, out);
      const jpeg = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Your browser couldn't prepare the photo."))), 'image/jpeg', 0.9),
      );
      await onSave(jpeg);
    } catch (err) {
      setError((err as Error).message || "The photo wasn't saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={saving ? () => undefined : onCancel}
      title="Crop your photo"
      description="Drag the photo or use the arrow keys to choose what shows in the circle."
      footer={
        <>
          <Button type="button" variant="quiet" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={!crop || saving}>
            {saving ? 'Saving…' : error && crop ? 'Try again' : 'Save photo'}
          </Button>
        </>
      }
    >
      <div className="cropper">
        {!src && !error && <p className="muted small" role="status">Opening your photo…</p>}
        {src && size && crop && (
          <>
            <div
              ref={frame}
              className="crop-frame"
              tabIndex={0}
              role="group"
              aria-label="Photo position. Use the arrow keys to move it and the plus and minus keys to zoom."
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
              onKeyDown={onKeyDown}
            >
              <CropImage src={src} w={size.w} h={size.h} crop={crop} size={view} />
              <span className="crop-circle" aria-hidden="true" />
            </div>
            <div className="crop-tools">
              <Button type="button" variant="secondary" className="icon-button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.2)} disabled={crop.zoom <= 1}>
                <Minus size={18} aria-hidden="true" />
              </Button>
              <label className="crop-zoom">
                <span className="sr-only">Zoom</span>
                <input
                  type="range"
                  min={1}
                  max={MAX_ZOOM}
                  step={0.01}
                  value={crop.zoom}
                  aria-valuetext={`${Math.round(crop.zoom * 100)}%`}
                  onChange={(e) => update((c) => ({...c, zoom: Number(e.target.value)}))}
                />
              </label>
              <Button type="button" variant="secondary" className="icon-button" aria-label="Zoom in" onClick={() => zoomBy(1.2)} disabled={crop.zoom >= MAX_ZOOM}>
                <Plus size={18} aria-hidden="true" />
              </Button>
              <Button type="button" variant="quiet" onClick={() => setCrop(centeredCrop(size.w, size.h))}>
                <RotateCcw size={16} aria-hidden="true" />
                Reset
              </Button>
            </div>
            <div className="crop-preview">
              <span className="crop-mini" aria-hidden="true">
                <CropImage src={src} w={size.w} h={size.h} crop={crop} size={44} />
              </span>
              <span className="muted small">How it looks next to your name. To use a wider part of the photo later, choose the photo again.</span>
            </div>
          </>
        )}
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
