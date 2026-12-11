import { landingImage, OG_SIZE } from "@/lib/og/landing";

export const alt = "How do I buy shares in Kenya? Open a CDS account through a licensed broker. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

// Rising bars with no scale or labels: a picture of a market, not a claim about one.
const bars = [120, 190, 150, 250, 230, 330, 400];

export default function Image() {
  return landingImage({
    section: "Stocks",
    path: "/stocks",
    background: "#0f172a",
    accent: "#34d399",
    muted: "#94a3b8",
    headline: "How do I buy shares in Kenya?",
    headlineSize: 80,
    line: "Open a CDS account through a licensed broker.",
    art: (
      <div style={{ display: "flex", alignItems: "flex-end", gap: 18, width: 444, height: 420 }}>
        {bars.map((h, i) => (
          <div key={h} style={{ display: "flex", width: 48, height: h, borderRadius: 14, background: i === bars.length - 1 ? "#34d399" : "#1f6f55" }} />
        ))}
      </div>
    ),
  });
}
