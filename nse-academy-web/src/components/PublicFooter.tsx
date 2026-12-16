import Link from "next/link";
import AndroidAppLink from "@/components/AndroidAppLink";
import { TrackedAnchor } from "@/components/TrackedLink";
import { derivUrl } from "@/lib/deriv";

export default function PublicFooter() {
  return (
    <footer className="border-t border-gray-100 py-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-center justify-between gap-4 text-sm text-gray-400">
        <span>
          © 2026 NSE Academy -{" "}
          <a
            href="https://vitaldigitalmedia.net/infinity-digital-works/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-gray-600 transition-colors"
          >
            Infinity Digital Works
          </a>
        </span>
        <div className="flex flex-wrap justify-center gap-x-6 gap-y-2">
          <Link href="/blog" className="hover:text-gray-600 transition-colors">Blog</Link>
          <Link href="/stocks" className="hover:text-gray-600 transition-colors">Stocks</Link>
          <Link href="/forex" className="hover:text-gray-600 transition-colors">Forex</Link>
          <Link href="/crypto" className="hover:text-gray-600 transition-colors">Crypto</Link>
          <Link href="/derivatives" className="hover:text-gray-600 transition-colors">Derivatives</Link>
          <Link href="/companies" className="hover:text-gray-600 transition-colors">Companies</Link>
          <Link href="/market-report" className="hover:text-gray-600 transition-colors">Market Report</Link>
          <Link href="/heatmap" className="hover:text-gray-600 transition-colors">Heatmap</Link>
          <Link href="/research" className="hover:text-gray-600 transition-colors">Research</Link>
          <Link href="/model-portfolios" className="hover:text-gray-600 transition-colors">Model Portfolios</Link>
          <Link href="/store" className="hover:text-gray-600 transition-colors">Store</Link>
          <Link href="/calculators" className="hover:text-gray-600 transition-colors">Calculators</Link>
          <Link href="/pricing" className="hover:text-gray-600 transition-colors">Pricing</Link>
          <Link href="/glossary" className="hover:text-gray-600 transition-colors">Glossary</Link>
          <Link href="/faq" className="hover:text-gray-600 transition-colors">FAQ</Link>
          <Link href="/about" className="hover:text-gray-600 transition-colors">About</Link>
          <Link href="/contact" className="hover:text-gray-600 transition-colors">Contact</Link>
          <Link href="/privacy" className="hover:text-gray-600 transition-colors">Privacy</Link>
          <Link href="/terms" className="hover:text-gray-600 transition-colors">Terms</Link>
          <Link href="/delete-account" className="hover:text-gray-600 transition-colors">Delete account</Link>
          <TrackedAnchor
            href={derivUrl("footer")}
            target="_blank"
            rel="noopener"
            event="deriv_bot_lab_clicked"
            eventProps={{ placement: "footer" }}
            className="hover:text-gray-600 transition-colors"
          >
            Deriv Bot Lab
          </TrackedAnchor>
          <AndroidAppLink placement="footer" />
          <Link href="/blog/rss.xml" className="hover:text-gray-600 transition-colors">RSS</Link>
        </div>
      </div>
    </footer>
  );
}
