// Share pictures for the pages that are a headline and a short list of what is on them.

import { landingImage } from "@/lib/og/landing";

export const THEMES = {
  slate: { background: "#0f172a", accent: "#34d399", muted: "#94a3b8", chip: "#1e293b", chipText: "#cbd5e1", on: "#052e22" },
  emerald: { background: "#064e3b", accent: "#6ee7b7", muted: "#9fc5b6", chip: "#0a6249", chipText: "#d1fae5", on: "#052e22" },
  teal: { background: "#083f44", accent: "#5eead4", muted: "#99c2c4", chip: "#12565c", chipText: "#ccfbf1", on: "#042f2e" },
  indigo: { background: "#1e1b4b", accent: "#a5b4fc", muted: "#a5a3c7", chip: "#312e6b", chipText: "#e0e7ff", on: "#1e1b4b" },
};

export interface PageCard {
  section: string;
  path: string;
  headline: string;
  headlineSize?: number;
  line: string;
  theme: keyof typeof THEMES;
  /** What the page holds, as a column of labels. Without it the logo fills that side. */
  items?: string[];
  highlight?: string;
}

export function pageImage({ items, highlight, theme, headlineSize = 72, ...card }: PageCard) {
  const t = THEMES[theme];
  return landingImage({
    ...card,
    headlineSize,
    background: t.background,
    accent: t.accent,
    muted: t.muted,
    art: items ? (
      <div style={{ display: "flex", flexDirection: "column", gap: 16, width: 420 }}>
        {items.map((name) => {
          const on = name === highlight;
          return (
            <div
              key={name}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                height: 76,
                padding: "0 30px",
                borderRadius: 20,
                background: on ? t.accent : t.chip,
                color: on ? t.on : t.chipText,
                fontSize: 30,
                fontWeight: on ? 900 : 500,
              }}
            >
              {name}
              <div style={{ display: "flex", width: 22, height: 22, borderRadius: 22, background: on ? t.on : t.accent, opacity: on ? 1 : 0.45 }} />
            </div>
          );
        })}
      </div>
    ) : (
      <svg width="380" height="380" viewBox="0 0 32 32">
        <rect width="32" height="32" rx="7" fill={t.chip} />
        <polyline points="6,24 6,8 26,24 26,8" stroke={t.accent} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </svg>
    ),
  });
}
