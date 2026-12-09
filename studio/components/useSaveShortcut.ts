"use client";

import { useEffect, useRef, useState } from "react";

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

// The shortcut as the Save buttons show it: ⌘S on a Mac, Ctrl+S elsewhere.
// Starts as ⌘S (the server can't know) and corrects itself after loading.
export function useSaveShortcutLabel(): string {
  const [label, setLabel] = useState("⌘S");
  useEffect(() => {
    if (!/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setLabel("Ctrl+S");
  }, []);
  return label;
}
