import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "What kind of investor are you? A free 10-question quiz. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Profiler",
    path: "/investor-profiler",
    theme: "emerald",
    headline: "What kind of investor are you?",
    line: "A free 10-question quiz.",
    items: ["Conservative", "Moderate", "Aggressive", "Dividend Seeker", "Growth Investor"],
  });
}
