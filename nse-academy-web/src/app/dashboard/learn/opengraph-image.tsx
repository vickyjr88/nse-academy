// /learn is a rewrite to this folder.

import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "Learn to invest on the NSE. Courses from your first trade to a diversified portfolio. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Learn",
    path: "/learn",
    theme: "emerald",
    headline: "Learn to invest on the NSE",
    line: "Courses from your first trade to a diversified portfolio.",
  });
}
