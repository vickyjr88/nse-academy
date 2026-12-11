import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "Find a financial advisor. Independent advisors offering NSE investment guidance. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Advisors",
    path: "/advisors",
    theme: "slate",
    headline: "Find a financial advisor",
    line: "Independent advisors offering NSE investment guidance.",
  });
}
