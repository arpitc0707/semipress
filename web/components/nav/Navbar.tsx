import type { NavItem } from "@/lib/site";
import { NavLinks } from "./NavLinks";

export function Navbar({
  siteTitle,
  nav,
  homeLabel,
  logoUrl,
  iconUrl,
}: {
  siteTitle: string | null;
  nav: NavItem[];
  homeLabel: string;
  logoUrl: string | null;
  iconUrl: string | null;
}) {
  const homeItem: NavItem = { label: homeLabel, href: "/" };
  const items = [homeItem, ...nav.filter((item) => item.href !== homeItem.href)];

  return (
    <header className="w-full px-4 py-6 text-center sm:px-6">
      <div className="flex items-center justify-start sm:grid sm:grid-cols-[2.5rem_1fr_2.5rem]">
        <a
          href="/"
          aria-hidden="true"
          tabIndex={-1}
          className="hidden h-10 w-10 items-center justify-self-start sm:inline-flex"
        >
          {iconUrl && <img src={iconUrl} alt="" width={160} height={160} className="h-10 w-10 rounded" />}
        </a>
        <a href="/" className="inline-flex items-center sm:justify-self-center">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={siteTitle ?? ""}
              className="h-8 w-auto max-w-none shrink-0 sm:h-10"
            />
          ) : (
            <span className="font-serif text-2xl font-bold sm:text-3xl">{siteTitle}</span>
          )}
        </a>
        <div className="hidden h-10 w-10 sm:block" />
      </div>
      <div className="mt-3">
        <span aria-hidden="true" className="block h-px w-full bg-muted/20" />
        <nav className="flex justify-center gap-6 py-2.5 text-sm font-semibold">
          <NavLinks items={items} />
        </nav>
        <span aria-hidden="true" className="block h-px w-full bg-muted/20" />
      </div>
    </header>
  );
}
