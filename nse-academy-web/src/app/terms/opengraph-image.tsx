import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "Terms of service. The terms for using NSE Academy. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Legal",
    path: "/terms",
    theme: "slate",
    headline: "Terms of service",
    line: "The terms for using NSE Academy.",
  });
}
