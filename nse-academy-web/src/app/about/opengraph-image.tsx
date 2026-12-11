import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "Independent investor education for Kenya. Learn how the Nairobi Securities Exchange works. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "About",
    path: "/about",
    theme: "emerald",
    headline: "Independent investor education for Kenya",
    headlineSize: 64,
    line: "Learn how the Nairobi Securities Exchange works.",
    items: ["Investor profiler", "Company profiles", "Daily market report", "Calculators"],
  });
}
