import type { NavItem, SiteFooter } from "@/lib/site";

export function Footer({ copyright, links }: SiteFooter) {
  if (!copyright && links.length === 0) return null;

  return (
    <footer className="mt-16 border-t border-muted/20 px-4 py-8 text-center text-sm text-muted sm:px-6">
      {links.length > 0 && (
        <nav aria-label="Footer" className="flex flex-wrap justify-center gap-x-6 gap-y-2">
          {links.map((link: NavItem) => (
            <a key={link.href} href={link.href} className="hover:text-accent">
              {link.label}
            </a>
          ))}
        </nav>
      )}
      {copyright && (
        <p className={links.length > 0 ? "mt-4" : undefined}>
          © {new Date().getFullYear()} {copyright}
        </p>
      )}
    </footer>
  );
}
