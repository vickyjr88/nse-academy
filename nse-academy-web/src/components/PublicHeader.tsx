import Link from "next/link";
import MobileNav, { type NavLink } from "./MobileNav";

interface Props {
  activeHref?: string;
  links?: { label: string; href: string; activeHref?: string }[];
  cta?: { label: string; href: string };
  mobileLinks?: NavLink[];
}

const DEFAULT_LINKS = [
  { label: "Blog", href: "/blog" },
  { label: "Stocks", href: "/stocks" },
  { label: "Forex", href: "/forex" },
  { label: "Crypto", href: "/crypto" },
  { label: "Derivatives", href: "/derivatives" },
  { label: "Companies", href: "/companies" },
  { label: "Market Report", href: "/market-report" },
  { label: "Heatmap", href: "/heatmap" },
  { label: "Advisors", href: "/advisors" },
  { label: "Store", href: "/store" },
  { label: "Calculators", href: "/calculators" },
  { label: "Pricing", href: "/pricing" },
  { label: "Glossary", href: "/glossary" },
  { label: "FAQ", href: "/faq" },
  { label: "Contact", href: "/contact" },
  { label: "Log in", href: "/auth/login" },
];

export default function PublicHeader({
  links = DEFAULT_LINKS,
  cta = { label: "Get started", href: "/auth/register" },
  mobileLinks,
}: Props) {
  return (
    <header className="border-b border-gray-100 sticky top-0 bg-white/95 backdrop-blur z-10">
      <div className="max-w-6xl min-[1400px]:max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="font-bold text-xl text-emerald-700 whitespace-nowrap shrink-0">
          NSE Academy
        </Link>

        {/* Desktop nav */}
        <nav className="hidden min-[1400px]:flex items-center gap-4 whitespace-nowrap text-sm text-gray-600">
          {links.filter((link) => link.href !== "/contact").map((link) => (
            <Link key={link.href} href={link.href} className="hover:text-gray-900 transition-colors">
              {link.label}
            </Link>
          ))}
        </nav>

        {/* CTA + hamburger */}
        <div className="flex items-center gap-2">
          <Link
            href={cta.href}
            className="hidden min-[1400px]:inline-flex whitespace-nowrap text-sm bg-emerald-700 text-white px-4 py-2 rounded-lg hover:bg-emerald-800 transition-colors"
          >
            {cta.label}
          </Link>
          <MobileNav
            links={mobileLinks ?? links.map((l) => ({ label: l.label, href: l.href }))}
            cta={cta}
          />
        </div>
      </div>
    </header>
  );
}
