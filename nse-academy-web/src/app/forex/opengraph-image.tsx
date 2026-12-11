import { landingImage, OG_SIZE } from "@/lib/og/landing";

export const alt = "Is forex trading legal in Kenya? Yes, through a broker licensed by the CMA. NSE Academy.";
export const size = OG_SIZE;
export const contentType = "image/png";

const coins = [
  { sign: "$", size: 250, left: 20, top: 40, fill: "#7dd3fc", ink: "#082f49" },
  { sign: "€", size: 190, left: 250, top: 190, fill: "#e0f2fe", ink: "#082f49" },
  { sign: "£", size: 150, left: 70, top: 320, fill: "#0369a1", ink: "#f0f9ff" },
  { sign: "¥", size: 120, left: 300, top: 40, fill: "#075985", ink: "#f0f9ff" },
];

export default function Image() {
  return landingImage({
    section: "Forex",
    path: "/forex",
    background: "#082f49",
    accent: "#7dd3fc",
    muted: "#94a3b8",
    headline: "Is forex trading legal in Kenya?",
    headlineSize: 76,
    line: "Yes, with a CMA-licensed broker.",
    art: (
      <div style={{ display: "flex", position: "relative", width: 440, height: 500 }}>
        {coins.map((c) => (
          <div
            key={c.sign}
            style={{
              position: "absolute",
              left: c.left,
              top: c.top,
              width: c.size,
              height: c.size,
              borderRadius: c.size,
              border: "10px solid #082f49",
              background: c.fill,
              color: c.ink,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: c.size * 0.56,
              fontWeight: 900,
            }}
          >
            {c.sign}
          </div>
        ))}
      </div>
    ),
  });
}
