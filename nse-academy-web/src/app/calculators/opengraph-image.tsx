import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "NSE investment calculators. Free tools for fees, yields, growth and income targets. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Calculators",
    path: "/calculators",
    theme: "teal",
    headline: "NSE investment calculators",
    line: "Free tools for fees, yields, growth and income targets.",
    items: ["Broker fees", "Dividend yield", "Compound growth", "DCA", "Income target"],
  });
}
