// A help tooltip that appears straight away on hover or keyboard focus. Used
// instead of the native title attribute, which shows only after a delay, not
// at all in some embedded browsers, and never on a disabled button.
import { useId, type ReactNode } from "react";

export function Tooltip({ text, children, align = "right" }: { text: string; children: ReactNode; align?: "left" | "right" }) {
  const id = useId();
  return (
    <span className="group relative inline-flex" aria-describedby={id}>
      {children}
      <span
        id={id}
        role="tooltip"
        className={`pointer-events-none absolute top-full z-40 mt-2 w-72 rounded bg-ink px-3 py-2 text-xs font-normal normal-case leading-relaxed text-white opacity-0 shadow-lg transition-opacity delay-150 group-hover:opacity-100 group-focus-within:opacity-100 ${align === "right" ? "right-0" : "left-0"}`}
      >
        {text}
      </span>
    </span>
  );
}
