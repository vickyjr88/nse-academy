import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "Stock market terms, in plain language. The words used on the Nairobi Securities Exchange. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Glossary",
    path: "/glossary",
    theme: "indigo",
    headline: "Stock market terms, in plain language",
    headlineSize: 68,
    line: "The words used on the Nairobi Securities Exchange.",
    items: ["Dividend", "CDS account", "Rights issue", "Bonus issue", "Price limit"],
  });
}
