import { checkoutPathFor, subscriberAccessProducts, tierGrantsAccess } from './ebook-access';

const guide = { id: 'guide', includedInIntermediary: true, includedInPremium: true };
const starter = { id: 'starter', includedInIntermediary: false, includedInPremium: true };
const forex = { id: 'forex', includedInIntermediary: false, includedInPremium: false };
const books = [guide, starter, forex];

describe('ebook-access', () => {
  it('lists nothing for inactive, missing or free subscriptions - never null', () => {
    expect(subscriberAccessProducts('free', true, books)).toEqual([]);
    expect(subscriberAccessProducts('premium', false, books)).toEqual([]);
    expect(subscriberAccessProducts(undefined, true, books)).toEqual([]);
  });

  it('includes only the books marked for the plan', () => {
    expect(subscriberAccessProducts('intermediary', true, books)).toEqual(['guide']);
    expect(subscriberAccessProducts('premium', true, books)).toEqual(['guide', 'starter']);
  });

  it('keeps a course add-on out of every plan unless it is marked', () => {
    expect(tierGrantsAccess('premium', forex)).toBe(false);
    expect(tierGrantsAccess('intermediary', forex)).toBe(false);
    expect(tierGrantsAccess('free', guide)).toBe(false);
    expect(tierGrantsAccess('premium', null)).toBe(false);
  });

  it('builds the checkout path for unpaid downloads', () => {
    expect(checkoutPathFor('abc')).toBe('/ebooks/buy/abc');
  });
});
