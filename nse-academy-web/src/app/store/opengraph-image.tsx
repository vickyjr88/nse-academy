import { getDigitalProducts, pickHeadlineEbook } from "@/lib/dexter";
import { coverData } from "@/lib/og/cover";
import { landingImage, OG_SIZE } from "@/lib/og/landing";

export const alt = "Investing guides for Kenyans: shares, forex and crypto. NSE Academy store.";
export const size = OG_SIZE;
export const contentType = "image/png";

// Drawn per request, so it shows the covers on sale now rather than whatever the catalogue held during a deploy.
export const dynamic = "force-dynamic";

export default async function Image() {
  const books = await getDigitalProducts();
  const headline = pickHeadlineEbook(books);
  const ordered = headline ? [headline, ...books.filter((b) => b.id !== headline.id)] : [];
  const covers = (await Promise.all(ordered.slice(0, 4).map((b) => (b.thumbnail ? coverData(b.thumbnail) : null)))).filter(
    (c): c is string => c !== null,
  );

  return landingImage({
    section: "Store",
    path: "/store",
    background: "#064e3b",
    accent: "#6ee7b7",
    muted: "#9fc5b6",
    headline: "Investing guides for Kenyans",
    headlineSize: 78,
    line: "Shares, forex and crypto, explained in plain language.",
    art: covers.length > 0 && (
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignContent: "center", gap: 16, width: 496 }}>
        {covers.map((src, i) => (
          // The covers are 3:2 pictures with the book in the middle, so they are shown whole.
          <img key={i} src={src} alt="" width={240} height={160} style={{ borderRadius: 16, objectFit: "cover" }} />
        ))}
      </div>
    ),
  });
}
