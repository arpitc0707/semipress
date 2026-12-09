"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

// Two panes with a draggable divider. The left pane's width is a percentage,
// kept between MIN and MAX and remembered in localStorage.
const KEY = "studio:split";
const MIN = 25;
const MAX = 75;
const DEFAULT = 50;
const STEP = 2;

const clamp = (n: number) => Math.min(MAX, Math.max(MIN, n));

export function SplitPane({ left, right }: { left: ReactNode; right: ReactNode }) {
  const container = useRef<HTMLDivElement>(null);
  const [percent, setPercent] = useState(DEFAULT);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const saved = Number(window.localStorage.getItem(KEY));
    if (saved) setPercent(clamp(saved));
  }, []);

  const update = useCallback((next: number) => {
    const value = clamp(Math.round(next * 10) / 10);
    setPercent(value);
    window.localStorage.setItem(KEY, String(value));
  }, []);

  function onPointerMove(event: React.PointerEvent) {
    if (!dragging || !container.current) return;
    const box = container.current.getBoundingClientRect();
    update(((event.clientX - box.left) / box.width) * 100);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowLeft") update(percent - STEP);
    else if (event.key === "ArrowRight") update(percent + STEP);
    else if (event.key === "Home") update(MIN);
    else if (event.key === "End") update(MAX);
    else return;
    event.preventDefault();
  }

  return (
    <div
      ref={container}
      className={`grid min-h-0 flex-1 ${dragging ? "cursor-col-resize select-none" : ""}`}
      style={{ gridTemplateColumns: `${percent}fr auto ${100 - percent}fr` }}
    >
      <div className="flex min-h-0 min-w-0 flex-col">{left}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize editor and preview"
        aria-valuenow={percent}
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        tabIndex={0}
        title="Drag to resize. Double-click to reset."
        // Pointer capture keeps the drag going over the preview's iframe.
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDragging(true);
        }}
        onPointerMove={onPointerMove}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onDoubleClick={() => update(DEFAULT)}
        onKeyDown={onKeyDown}
        // A 1px line with a wider grab area that tints on hover.
        className={`relative w-1.5 cursor-col-resize transition-colors before:absolute before:inset-y-0 before:left-1/2 before:w-px before:-translate-x-1/2 before:bg-ink/10 hover:bg-accent/20 focus:bg-accent/20 focus:outline-none ${dragging ? "bg-accent/30" : ""}`}
      />
      {/* While dragging, the iframe mustn't swallow pointer events. */}
      <div className={`min-h-0 min-w-0 overflow-y-auto p-8 ${dragging ? "pointer-events-none" : ""}`}>{right}</div>
    </div>
  );
}
