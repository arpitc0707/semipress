"use client";

import { createContext, useContext, type ReactNode } from "react";

export type NavPanel = { id: string; label: string };

// The extension panels for the header's section nav. The root layout reads
// them on the server, so the nav is complete on first render without a fetch.
const PanelsContext = createContext<NavPanel[]>([]);

export function PanelsProvider({ panels, children }: { panels: NavPanel[]; children: ReactNode }) {
  return <PanelsContext.Provider value={panels}>{children}</PanelsContext.Provider>;
}

export function usePanels(): NavPanel[] {
  return useContext(PanelsContext);
}
