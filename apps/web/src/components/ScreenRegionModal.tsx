'use client';

import { useEffect, useRef, useState } from 'react';
import { Crop, Maximize2, X } from 'lucide-react';

interface ScreenRegionModalProps {
  open: boolean;
  frameDataUrl: string | null;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

export function ScreenRegionModal({
  open,
  frameDataUrl,
  onCancel,
  onConfirm,
}: ScreenRegionModalProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [start, setStart] = useState<{ x: number; y: number } | null>(null);
  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  useEffect(() => {
    setRect(null);
    setStart(null);
    setDragging(false);
  }, [frameDataUrl, open]);

  if (!open || !frameDataUrl) return null;

  function getRelativePoint(e: React.MouseEvent<HTMLDivElement>) {
    const bounds = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(e.clientX - bounds.left, bounds.width)),
      y: Math.max(0, Math.min(e.clientY - bounds.top, bounds.height)),
    };
  }

  function handleMouseDown(e: React.MouseEvent<HTMLDivElement>) {
    const pt = getRelativePoint(e);
    setDragging(true);
    setStart(pt);
    setRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
  }

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    if (!dragging || !start) return;
    const pt = getRelativePoint(e);
    setRect({
      x: Math.min(start.x, pt.x),
      y: Math.min(start.y, pt.y),
      w: Math.abs(pt.x - start.x),
      h: Math.abs(pt.y - start.y),
    });
  }

  function handleMouseUp() {
    setDragging(false);
  }

  function handleCropConfirm() {
    if (!frameDataUrl) return;
    if (!rect || rect.w < 12 || rect.h < 12 || !imgRef.current) {
      onConfirm(frameDataUrl);
      return;
    }

    const img = imgRef.current;
    const scaleX = img.naturalWidth / img.clientWidth;
    const scaleY = img.naturalHeight / img.clientHeight;

    const sx = Math.round(rect.x * scaleX);
    const sy = Math.round(rect.y * scaleY);
    const sw = Math.max(1, Math.round(rect.w * scaleX));
    const sh = Math.max(1, Math.round(rect.h * scaleY));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      onConfirm(frameDataUrl);
      return;
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    onConfirm(canvas.toDataURL('image/png'));
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0B1220]/85 p-4">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#2A3F66] bg-[#14264A] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#2A3F66] px-5 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Crop className="h-4 w-4 text-[#A9C0F5]" />
            Drag to select any region of the captured screen
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onConfirm(frameDataUrl)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A3F66] bg-[#243B6B]/50 px-3 py-1.5 text-xs font-medium text-white hover:bg-[#243B6B]"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              Use Full Screen
            </button>
            <button
              type="button"
              onClick={handleCropConfirm}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#14264A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1E3668]"
            >
              <Crop className="h-3.5 w-3.5" />
              {rect && rect.w >= 12 ? 'Capture Selected Region' : 'Confirm'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg p-1.5 text-[#A9C0F5] hover:bg-[#243B6B]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto bg-[#0B1220] p-4">
          <div
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            className="relative inline-block cursor-crosshair select-none"
          >
            <img
              ref={imgRef}
              src={frameDataUrl}
              alt="Screen capture"
              draggable={false}
              className="max-h-[75vh] max-w-full rounded-lg border border-[#2A3F66]"
            />
            {rect && rect.w > 2 && rect.h > 2 && (
              <div
                style={{
                  left: rect.x,
                  top: rect.y,
                  width: rect.w,
                  height: rect.h,
                }}
                className="pointer-events-none absolute border-2 border-[#93C5FD] bg-[#DBEAFE]/20"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
