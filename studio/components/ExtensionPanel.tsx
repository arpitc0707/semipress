"use client";

import { useEffect, useRef } from "react";
import { bridgeMessage } from "@/lib/panel-bridge";

// Hosts an extension's panel in a sandboxed iframe (no same-origin access to
// the Studio) and answers its file requests through the Studio's API.
export function ExtensionPanel({ id, label, entryFile, allow }: { id: string; label: string; entryFile: string; allow: string[] }) {
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const target = frame.current?.contentWindow;
      if (!target || event.source !== target) return;
      const reply = await bridgeMessage(event.data, async (op, args) => {
        try {
          const res = await fetch(`/api/ext/${encodeURIComponent(id)}/files`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ op, args }),
          });
          const body = await res.json().catch(() => ({}));
          return res.ok ? { ok: true, result: body.result } : { ok: false, error: body.error?.message ?? res.statusText };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
      });
      // The sandboxed frame's origin is opaque, so "*" is the only target that reaches it.
      if (reply) target.postMessage(reply, "*");
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [id]);

  const sandbox = ["allow-scripts", ...allow.filter((a) => a === "downloads" || a === "popups").map((a) => `allow-${a}`)].join(" ");
  return (
    <iframe
      ref={frame}
      title={label}
      src={`/ext-assets/${encodeURIComponent(id)}/${entryFile}`}
      sandbox={sandbox}
      className="block h-[calc(100vh-3.5rem)] w-full border-0 bg-white"
    />
  );
}
