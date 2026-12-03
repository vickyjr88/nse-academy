import { MORE_CARDS_TEXT, X_CLASSIC_MEDIA, X_MAX_MEDIA, isMediaCountRefusal, splitForFallback } from './x-media';

describe('limits', () => {
  it('offers X\'s current limit and keeps the old one for the fallback', () => {
    expect(X_MAX_MEDIA).toBe(20);
    expect(X_CLASSIC_MEDIA).toBe(4);
  });
});

describe('isMediaCountRefusal', () => {
  it.each([
    'X API 400: You cannot attach more than 4 photos to a Post',
    'X API 403: Too many media ids were provided',
    'X API 400: media.media_ids must have at most 4 items',
    'X API 400: A Post can contain a maximum of four images',
    'X API 400: Tweet exceeds the media limit of 4 attachments',
  ])('recognises a refusal about the number of images: %s', (m) => {
    expect(isMediaCountRefusal(m)).toBe(true);
  });

  it.each([
    'X API 401: X did not recognise the keys',
    'X API 429: Too Many Requests',
    'X API 403: You are not permitted to perform this action',
    'X API 400: Tweet text is too long',
    'X API 403: Duplicate content',
    'Network Error',
  ])('does not treat anything else as one: %s', (m) => {
    expect(isMediaCountRefusal(m)).toBe(false);
  });
});

describe('splitForFallback', () => {
  it('puts the first four in the post and the rest in replies of up to four', () => {
    expect(splitForFallback(['a', 'b', 'c', 'd', 'e'])).toEqual({ first: ['a', 'b', 'c', 'd'], rest: [['e']] });
    expect(splitForFallback([1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual({ first: [1, 2, 3, 4], rest: [[5, 6, 7, 8], [9]] });
  });

  it('has no replies when four or fewer', () => {
    expect(splitForFallback(['a', 'b'])).toEqual({ first: ['a', 'b'], rest: [] });
    expect(splitForFallback([])).toEqual({ first: [], rest: [] });
  });

  it('says what the reply is', () => {
    expect(MORE_CARDS_TEXT).toBe("The rest of today's report.");
  });
});
