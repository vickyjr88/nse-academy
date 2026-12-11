// The share preview picture for the Forex, Crypto and Store pages: what WhatsApp, X and Facebook show for a link.
// The words here are cached by those apps for a long time, so keep dates, counts and prices out of them.

import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";

export const OG_SIZE = { width: 1200, height: 630 };

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));

export interface LandingCard {
  /** The section name shown beside the logo. */
  section: string;
  /** The address printed at the foot of the picture. */
  path: string;
  background: string;
  accent: string;
  muted: string;
  headline: string;
  headlineSize: number;
  /** The short answer or promise under the headline. */
  line: string;
  /** Fills the right-hand side. Without it the words take the full width. */
  art?: ReactNode;
}

export async function landingImage(card: LandingCard) {
  const [black, medium] = await Promise.all([font("Roboto-Black.ttf"), font("Roboto-Medium.ttf")]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 64px",
          background: card.background,
          color: "white",
          fontFamily: "Roboto",
          fontWeight: 500,
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: card.art ? 548 : 960,
            height: "100%",
            padding: "58px 0 52px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <svg width="46" height="46" viewBox="0 0 32 32">
              <rect width="32" height="32" rx="6" fill="#047857" />
              <polyline points="6,24 6,8 26,24 26,8" stroke="white" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </svg>
            <span style={{ fontSize: 24, letterSpacing: 2 }}>NSE ACADEMY</span>
            <span style={{ fontSize: 24, letterSpacing: 2, color: card.accent }}>{card.section.toUpperCase()}</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
            <div style={{ display: "flex", fontSize: card.headlineSize, fontWeight: 900, lineHeight: 1.04, letterSpacing: -1.5 }}>
              {card.headline}
            </div>
            <div style={{ display: "flex", fontSize: 31, lineHeight: 1.35, color: card.accent }}>{card.line}</div>
          </div>

          <div style={{ display: "flex", fontSize: 24, color: card.muted }}>{`nseacademy.co.ke${card.path}`}</div>
        </div>

        {card.art}
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Roboto", data: medium, weight: 500, style: "normal" },
        { name: "Roboto", data: black, weight: 900, style: "normal" },
      ],
    },
  );
}
