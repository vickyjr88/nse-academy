/**
 * Which books a subscription includes. Each book says so itself (EbookProduct.includedInIntermediary /
 * includedInPremium); course add-ons are normally included in neither.
 */

export const MAX_GUEST_DOWNLOADS = 2;

export interface TierInclusion {
  includedInIntermediary: boolean;
  includedInPremium: boolean;
}

export function tierGrantsAccess(tier: string, book: TierInclusion | null | undefined): boolean {
  if (!book) return false;
  if (tier === 'premium') return book.includedInPremium;
  if (tier === 'intermediary') return book.includedInIntermediary;
  return false;
}

/** The IDs of the books an active subscription includes. Always a list, never null. */
export function subscriberAccessProducts(
  tier: string | null | undefined,
  isActive: boolean,
  books: Array<TierInclusion & { id: string }>,
): string[] {
  if (!isActive || !tier) return [];
  return books.filter((b) => tierGrantsAccess(tier, b)).map((b) => b.id);
}

export function checkoutPathFor(productId: string): string {
  return `/ebooks/buy/${productId}`;
}
