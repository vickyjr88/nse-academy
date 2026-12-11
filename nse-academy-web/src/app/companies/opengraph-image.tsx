import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "NSE listed companies. What they do, their sector and their dividends. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Companies",
    path: "/companies",
    theme: "slate",
    headline: "NSE listed companies",
    line: "What they do, their sector and their dividends.",
    items: ["Banking", "Telecommunication", "Insurance", "Energy", "Manufacturing"],
  });
}
