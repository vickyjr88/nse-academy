import type { Metadata } from "next";
import { getDigitalProducts } from "@/lib/dexter";

// The page itself runs in the browser, so the title a shared link shows is set here.
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const book = (await getDigitalProducts()).find((b) => b.id === id);
  if (!book) return {};
  return {
    title: `${book.name} | NSE Academy`,
    description: book.description.replace(/\s+/g, " ").trim().slice(0, 160),
    alternates: { canonical: `/ebooks/buy/${book.id}` },
  };
}

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return children;
}
