"use client";
import type { ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { parseWidgetMarker, type WidgetComponentProps } from "@semipress/extension-api";
import { extensions } from "@/extensions.client.generated";

// Replaces each directive widget's fallback with the extension's component.
// A marker whose extension isn't installed keeps its fallback.
export function mountWidgets(container: HTMLElement): () => void {
  const roots: Root[] = [];
  container.querySelectorAll<HTMLElement>("[data-semipress-widget]").forEach((el) => {
    const marker = parseWidgetMarker(el.dataset.semipressWidget ?? null, el.dataset.props ?? null);
    if (!marker) return;
    const widget = extensions.find((e) => e.id === marker.id)?.webClient?.widgets?.[marker.name] as ComponentType<WidgetComponentProps> | undefined;
    if (!widget) return;
    const Widget = widget;
    const root = createRoot(el);
    root.render(<Widget props={marker.props} />);
    roots.push(root);
  });
  return () => {
    // Unmount after React finishes the current render.
    for (const root of roots) setTimeout(() => root.unmount(), 0);
  };
}
