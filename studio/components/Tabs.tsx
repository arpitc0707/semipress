import Link from "next/link";

const TABS = [
  { href: "/", label: "Posts" },
  { href: "/pages", label: "Pages" },
  { href: "/series", label: "Series" },
  { href: "/site", label: "Site" },
] as const;

// The Studio's top-level sections.
export function Tabs({ active }: { active: (typeof TABS)[number]["label"] }) {
  return (
    <nav aria-label="Sections" className="mb-8 flex gap-6 border-b text-sm">
      {TABS.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.label === active ? "page" : undefined}
          className={`-mb-px py-2 ${tab.label === active ? "border-b-2 border-ink font-medium" : "text-muted"}`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
