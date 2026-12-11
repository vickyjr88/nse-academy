import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "Privacy policy. How NSE Academy handles your information. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Legal",
    path: "/privacy",
    theme: "slate",
    headline: "Privacy policy",
    line: "How NSE Academy handles your information.",
  });
}
