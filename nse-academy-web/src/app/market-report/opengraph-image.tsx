import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "NSE daily market report. Who moved, where the money traded, and the lesson. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Market report",
    path: "/market-report",
    theme: "slate",
    headline: "NSE daily market report",
    line: "Who moved, where the money traded, and the lesson.",
    items: ["Gainers", "Losers", "Breadth", "Value traded"],
  });
}
