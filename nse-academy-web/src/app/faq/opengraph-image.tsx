import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "Your questions, answered. Pricing, the profiler, courses and NSE basics. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "FAQ",
    path: "/faq",
    theme: "indigo",
    headline: "Your questions, answered",
    line: "Pricing, the profiler, courses and NSE basics.",
    items: ["NSE investing basics", "Investor profiler", "Courses", "Pricing"],
  });
}
