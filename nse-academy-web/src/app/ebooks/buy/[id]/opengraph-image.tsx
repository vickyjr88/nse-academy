import { getDigitalProducts } from "@/lib/dexter";
import { coverData } from "@/lib/og/cover";
import { landingImage, OG_SIZE } from "@/lib/og/landing";
import { pageImage } from "@/lib/og/pages";

export const alt = "A guide from the NSE Academy store.";
export const size = OG_SIZE;
export const contentType = "image/png";

// Per request, so a changed cover or title shows without a deploy.
export const dynamic = "force-dynamic";

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const book = (await getDigitalProducts()).find((b) => b.id === id);
  if (!book) {
    return pageImage({ section: "Store", path: "/store", theme: "emerald", headline: "Investing guides for Kenyans", line: "From the NSE Academy store." });
  }

  // "Title: what it covers" or "Title | edition": the first part is the headline.
  const [title, ...rest] = book.name.split(/\s*[:|]\s*/);
  const cover = book.thumbnail ? await coverData(book.thumbnail) : null;

  return landingImage({
    section: "Store",
    path: "/store",
    background: "#064e3b",
    accent: "#6ee7b7",
    muted: "#9fc5b6",
    headline: title,
    headlineSize: title.length > 36 ? 54 : 68,
    line: rest.join(", ") || "A downloadable guide from NSE Academy.",
    art: cover && <img src={cover} alt="" width={510} height={340} style={{ borderRadius: 24, objectFit: "cover" }} />,
  });
}
