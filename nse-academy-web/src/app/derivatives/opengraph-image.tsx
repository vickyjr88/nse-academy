import { landingImage, OG_SIZE } from "@/lib/og/landing";

export const alt = "Can you trade derivatives in Kenya? NSE futures and options, and offshore platforms such as Deriv. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

// Two labelled columns, one for each half of the page.
const halves = [
  { label: "NSE", fill: "#c4b5fd", ink: "#2e1065", bars: [150, 230, 190] },
  { label: "OFFSHORE", fill: "#5b21b6", ink: "#ede9fe", bars: [210, 120, 260] },
];

export default function Image() {
  return landingImage({
    section: "Derivatives",
    path: "/derivatives",
    background: "#1e1042",
    accent: "#c4b5fd",
    muted: "#a5a0c0",
    headline: "Can you trade derivatives in Kenya?",
    headlineSize: 72,
    line: "NSE futures and options, and offshore platforms such as Deriv.",
    art: (
      <div style={{ display: "flex", gap: 28, width: 442, height: 440, alignItems: "flex-end" }}>
        {halves.map((h) => (
          <div key={h.label} style={{ display: "flex", flexDirection: "column", flex: 1, gap: 16 }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 10, height: 290 }}>
              {h.bars.map((b, i) => (
                <div key={i} style={{ display: "flex", flex: 1, height: b, borderRadius: 14, background: h.fill }} />
              ))}
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                padding: "14px 0",
                borderRadius: 16,
                background: h.fill,
                color: h.ink,
                fontSize: 30,
                fontWeight: 900,
                letterSpacing: 2,
              }}
            >
              {h.label}
            </div>
          </div>
        ))}
      </div>
    ),
  });
}
