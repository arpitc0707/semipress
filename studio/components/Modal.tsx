"use client";

// A dialog rendered straight into <body>. Rendering it inside the sticky
// header (as the Publish dialog once was) traps it: the header's
// backdrop-blur makes it the containing block for position: fixed, so the
// overlay covered only the header and the dialog was cut off.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function Modal({
  label,
  onClose,
  children,
  width = "max-w-lg",
}: {
  label: string;
  onClose?: () => void;
  children: ReactNode;
  width?: string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  // Kept in a ref so a new onClose each render doesn't re-run the effect
  // below (which would pull focus back to the panel every time).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    // Move focus into the dialog, so the button that opened it (and its
    // tooltip) lets go, and keyboard users land inside. A field that took
    // focus itself (autoFocus) keeps it.
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current?.();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [mounted]);

  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/25 backdrop-blur-[2px] p-4 sm:pt-16" role="dialog" aria-modal="true" aria-label={label}>
      <div ref={panel} tabIndex={-1} className={`w-full ${width} rounded-xl bg-paper shadow-2xl ring-1 ring-ink/10 outline-none`}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
