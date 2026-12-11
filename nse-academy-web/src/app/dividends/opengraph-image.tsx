import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "NSE dividend calendar. When the register closes and when the money is paid. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Dividends",
    path: "/dividends",
    theme: "teal",
    headline: "NSE dividend calendar",
    line: "When the register closes and when the money is paid.",
    items: ["Dividend per share", "Register closes", "Payment date"],
  });
}
