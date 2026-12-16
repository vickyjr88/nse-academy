/** Deriv Bot Lab, our sister site for Deriv bots and live tick analytics. */
export const DERIV_SITE_URL = "https://deriv.nseacademy.co.ke";

/**
 * The link to Deriv Bot Lab, tagged with where on this site the visitor clicked, so visits can be traced back to a placement
 * (the same idea as the Play Store link in app-links.ts).
 */
export function derivUrl(placement: string): string {
  const params = new URLSearchParams({ utm_source: "nseacademy_web", utm_medium: placement, utm_campaign: "main_site" });
  return `${DERIV_SITE_URL}/?${params.toString()}`;
}
