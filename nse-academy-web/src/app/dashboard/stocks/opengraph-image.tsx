// /stocks is a rewrite to this folder. No tickers or yields: the picture must not read as a recommendation.

import { OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "NSE shares matched to your profile. Stock Advisor, for Premium members. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return pageImage({
    section: "Stocks",
    path: "/stocks",
    theme: "slate",
    headline: "NSE shares matched to your profile",
    line: "Stock Advisor, for Premium members.",
    items: ["Conservative", "Moderate", "Aggressive", "Dividend Seeker", "Growth Investor"],
    highlight: "Dividend Seeker",
  });
}
