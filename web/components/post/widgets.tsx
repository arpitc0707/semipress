"use client";
import type { ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { parseWidgetMarker, type WidgetComponentProps } from "@semipress/extension-api";
import { extensions } from "@/extensions.client.generated";

// One root per widget element, so React StrictMode's mount/cleanup/mount
// reuses the root instead of creating a second one on the same element.
const roots = new WeakMap<HTMLElement, Root>();
// Bumped on every mount and cleanup; a deferred unmount only runs if its
// token is still current (the element wasn't re-mounted meanwhile).
const tokens = new WeakMap<HTMLElement, number>();

function bump(el: HTMLElement): number {
  const next = (tokens.get(el) ?? 0) + 1;
  tokens.set(el, next);
  return next;
}

// Replaces each directive widget's fallback with the extension's component.
// A marker whose extension isn't installed keeps its fallback.
export function mountWidgets(container: HTMLElement): () => void {
  const mounted: HTMLElement[] = [];
  container.querySelectorAll<HTMLElement>("[data-semipress-widget]").forEach((el) => {
    const marker = parseWidgetMarker(el.dataset.semipressWidget ?? null, el.dataset.props ?? null);
    if (!marker) return;
    const widget = extensions.find((e) => e.id === marker.id)?.webClient?.widgets?.[marker.name] as ComponentType<WidgetComponentProps> | undefined;
    if (!widget) return;
    const Widget = widget;
    bump(el); // cancels any pending unmount
    let root = roots.get(el);
    if (!root) {
      root = createRoot(el);
      roots.set(el, root);
    }
    root.render(<Widget props={marker.props} />);
    mounted.push(el);
  });
  return () => {
    // Unmount after React finishes the current render, unless re-mounted.
    for (const el of mounted) {
      const token = bump(el);
      setTimeout(() => {
        if (tokens.get(el) !== token) return;
        roots.get(el)?.unmount();
        roots.delete(el);
      }, 0);
    }
  };
}
