import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Crop, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';

interface SquareImageCropModalProps {
  file: File;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

const PREVIEW_SIZE = 280;
const OUTPUT_SIZE = 800;

export const SquareImageCropModal: React.FC<SquareImageCropModalProps> = ({
  file,
  onCancel,
  onConfirm,
}) => {
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState('');
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; baseX: number; baseY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0,
  });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let active = true;
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      setImgEl(img);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setLoadError('');
    };
    img.onerror = () => {
      if (!active) return;
      setLoadError('Gagal memuat berkas gambar. Pastikan format JPG, PNG, atau WEBP valid.');
    };
    img.src = objectUrl;
    return () => {
      active = false;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  const clampOffset = useCallback(
    (nextX: number, nextY: number, currentZoom: number, image: HTMLImageElement) => {
      const baseScale = Math.max(PREVIEW_SIZE / image.naturalWidth, PREVIEW_SIZE / image.naturalHeight);
      const drawW = image.naturalWidth * baseScale * currentZoom;
      const drawH = image.naturalHeight * baseScale * currentZoom;
      const maxX = Math.max(0, (drawW - PREVIEW_SIZE) / 2);
      const maxY = Math.max(0, (drawH - PREVIEW_SIZE) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, nextX)),
        y: Math.min(maxY, Math.max(-maxY, nextY)),
      };
    },
    []
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgEl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = PREVIEW_SIZE * dpr;
    canvas.height = PREVIEW_SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PREVIEW_SIZE, PREVIEW_SIZE);

    const baseScale = Math.max(PREVIEW_SIZE / imgEl.naturalWidth, PREVIEW_SIZE / imgEl.naturalHeight);
    const drawW = imgEl.naturalWidth * baseScale * zoom;
    const drawH = imgEl.naturalHeight * baseScale * zoom;
    const drawX = (PREVIEW_SIZE - drawW) / 2 + offset.x;
    const drawY = (PREVIEW_SIZE - drawH) / 2 + offset.y;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);
  }, [imgEl, zoom, offset]);

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.min(3, Math.max(1, nextZoom));
    setZoom(clampedZoom);
    if (imgEl) {
      setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom, imgEl));
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imgEl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      baseX: offset.x,
      baseY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !imgEl) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.baseX + dx, dragRef.current.baseY + dy, zoom, imgEl));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleConfirm = () => {
    if (!imgEl) return;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = OUTPUT_SIZE;
    outCanvas.height = OUTPUT_SIZE;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

    const ratio = OUTPUT_SIZE / PREVIEW_SIZE;
    const baseScale = Math.max(PREVIEW_SIZE / imgEl.naturalWidth, PREVIEW_SIZE / imgEl.naturalHeight);
    const drawW = imgEl.naturalWidth * baseScale * zoom * ratio;
    const drawH = imgEl.naturalHeight * baseScale * zoom * ratio;
    const drawX = (OUTPUT_SIZE - drawW) / 2 + offset.x * ratio;
    const drawY = (OUTPUT_SIZE - drawH) / 2 + offset.y * ratio;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);

    const dataUrl = outCanvas.toDataURL('image/jpeg', 0.88);
    onConfirm(dataUrl);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.97 }}
        className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Crop className="h-4 w-4 text-[#1E2D7D] dark:text-blue-300" />
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              Sesuaikan Foto Produk (Rasio 1:1)
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Geser gambar dan atur perbesaran agar foto produk pas di bingkai kotak <strong>1:1</strong>. Foto akan otomatis tersimpan setelah Anda konfirmasi.
          </p>

          {loadError ? (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-4 text-xs font-semibold text-[#D91B24]">
              {loadError}
            </div>
          ) : (
            <div className="flex flex-col items-center space-y-4">
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="relative w-[280px] h-[280px] rounded-2xl overflow-hidden border-2 border-[#1E2D7D] bg-slate-100 dark:bg-slate-800 touch-none select-none cursor-grab active:cursor-grabbing shadow-inner"
              >
                <canvas ref={canvasRef} className="w-[280px] h-[280px] block" />
                {/* Grid 3x3 Crop Helper */}
                <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                  {Array.from({ length: 9 }).map((_, idx) => (
                    <div key={idx} className="border border-white/25" />
                  ))}
                </div>
              </div>

              <div className="w-full max-w-[280px] flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleZoomChange(zoom - 0.15)}
                  className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  title="Perkecil"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => handleZoomChange(Number(e.target.value))}
                  aria-label="Atur perbesaran foto"
                  className="flex-1 accent-[#1E2D7D]"
                />
                <button
                  type="button"
                  onClick={() => handleZoomChange(zoom + 0.15)}
                  className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  title="Perbesar"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setOffset({ x: 0, y: 0 });
                  }}
                  className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-[#1E2D7D] cursor-pointer"
                  title="Atur ulang posisi"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          <div className="flex gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 h-11 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={!imgEl || Boolean(loadError)}
              onClick={handleConfirm}
              className="flex-1 h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E2D7D] text-sm font-bold text-white hover:bg-[#15205B] disabled:opacity-50 cursor-pointer"
            >
              <Check className="h-4 w-4" />
              <span>Pakai Foto 1:1</span>
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
