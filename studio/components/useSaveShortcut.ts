"use client";

import { useEffect, useRef } from "react";

// ⌘S (Ctrl+S elsewhere) saves the file open in the editor. The browser's own
// "Save page" never opens, even when there's nothing to save.
export function useSaveShortcut(canSave: boolean, save: () => void) {
  const latest = useRef({ canSave, save });
  latest.current = { canSave, save };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      if (latest.current.canSave) latest.current.save();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}
