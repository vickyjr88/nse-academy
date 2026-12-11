import { landingImage, OG_SIZE } from "@/lib/og/landing";

export const alt = "Is crypto legal in Kenya? It is not banned and not legal tender, and providers need a licence. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

// A chain of blocks, stepping down to the right.
const blocks = [
  { left: 0, top: 40, fill: "#fda4af" },
  { left: 156, top: 170, fill: "#ffe4e6" },
  { left: 312, top: 300, fill: "#be123c" },
];

export default function Image() {
  return landingImage({
    section: "Crypto",
    path: "/crypto",
    background: "#3b0a1e",
    accent: "#fda4af",
    muted: "#c4a3ae",
    headline: "Is crypto legal in Kenya?",
    headlineSize: 84,
    line: "Not banned, and not legal tender. Providers need a licence.",
    art: (
      <div style={{ display: "flex", position: "relative", width: 442, height: 440 }}>
        <svg width="442" height="440" viewBox="0 0 442 440" style={{ position: "absolute", left: 0, top: 0 }}>
          <path d="M65 105 L221 235 L377 365" stroke="#fda4af" strokeWidth="10" strokeDasharray="4 18" strokeLinecap="round" fill="none" />
        </svg>
        {blocks.map((b) => (
          <div
            key={b.left}
            style={{
              position: "absolute",
              left: b.left,
              top: b.top,
              width: 130,
              height: 130,
              borderRadius: 26,
              background: b.fill,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 14,
              padding: "0 24px",
            }}
          >
            {[82, 60, 72].map((w) => (
              <div key={w} style={{ display: "flex", width: w, height: 10, borderRadius: 10, background: "#3b0a1e", opacity: 0.55 }} />
            ))}
          </div>
        ))}
      </div>
    ),
  });
}
