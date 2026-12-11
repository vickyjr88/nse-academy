export interface DexterProduct {
  id: string;
  name: string;
  slug: string;
  category: string;
  price: number;
  compare_at_price: number | null;
  currency: string;
  thumbnail: string | null;
  in_stock: boolean;
  is_digital: boolean;
  description: string;
  status: string;
  /** Set when the product is an add-on: the CMS course it unlocks. */
  course_id?: string | null;
  /** The subscription plans that include it. */
  included_in?: string[];
}

export interface DexterStorefrontResponse {
  products: DexterProduct[];
  total: number;
}

const STOREFRONT_URL = `${process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || ""}/ebook/storefront`;

export async function getDigitalProducts(): Promise<DexterProduct[]> {
  try {
    const res = await fetch(STOREFRONT_URL, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return [];
    const json: DexterStorefrontResponse = await res.json();
    return (json.products ?? []).filter((p) => p.is_digital && p.status === "active");
  } catch {
    return [];
  }
}

/** The book to feature: the Complete Investor's Guide while it is on sale, otherwise the first one. */
export function pickHeadlineEbook(ebooks: DexterProduct[]): DexterProduct | null {
  if (ebooks.length === 0) return null;
  const guide = ebooks.find((b) => /complete\s+investor/i.test(b.name));
  return guide ?? ebooks[0];
}
