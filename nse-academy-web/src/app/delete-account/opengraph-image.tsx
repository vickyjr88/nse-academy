import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "Delete your account. How to ask, what is deleted and what we keep. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Account",
    path: "/delete-account",
    theme: "slate",
    headline: "Delete your account",
    line: "How to ask, what is deleted and what we keep.",
  });
}
