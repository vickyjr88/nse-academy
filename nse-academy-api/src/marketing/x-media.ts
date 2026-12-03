/**
 * How many images one X post can carry, and what to do when the API says no.
 *
 * X raised the limit from 4 photos to 20 in November 2026, but its developer documentation still lists four, so the API may
 * lag the apps. The daily report has five cards. The poster therefore offers all of them, and if X refuses the post because
 * of the number of images it posts the first four and puts the rest in a reply, so the report is never lost to a limit.
 */

/** The most images the poster will attach: X's current limit. */
export const X_MAX_MEDIA = 20;

/** The old limit, still the one in X's API documentation. */
export const X_CLASSIC_MEDIA = 4;

/** The reply that carries the cards that did not fit in the first post. */
export const MORE_CARDS_TEXT = "The rest of today's report.";

/**
 * True when X's refusal is about how many images a post carries, so that sending fewer will work. Anything else (a bad
 * key, a rate limit, text that is too long) must not be retried with fewer images: it would fail the same way.
 */
export function isMediaCountRefusal(message: string): boolean {
  const m = message.toLowerCase();
  if (!/\b(media|photos?|images?|attachments?)\b/.test(m)) return false;
  return /(more than|at most|maximum|max\b|exceed|too many|up to|limit|no more than|only \d+)/.test(m) && /\b(4|four|\d+)\b|too many|exceed/.test(m);
}

/** The first post takes the classic four; the rest go out in replies of up to four each, in order. */
export function splitForFallback<T>(items: T[]): { first: T[]; rest: T[][] } {
  const rest: T[][] = [];
  for (let i = X_CLASSIC_MEDIA; i < items.length; i += X_CLASSIC_MEDIA) rest.push(items.slice(i, i + X_CLASSIC_MEDIA));
  return { first: items.slice(0, X_CLASSIC_MEDIA), rest };
}
