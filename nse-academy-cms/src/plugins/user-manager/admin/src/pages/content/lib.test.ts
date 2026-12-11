// Run with: node --experimental-strip-types --test lib.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { CATEGORIES, EMPTY_DRAFT, TEMPLATE, addFaq, checks, faqQuestions, internalLinks, isoToNairobiInput, nairobiToIso, parseImport, readTime, slugify, toApi } from './lib.ts';

const here = new URL('.', import.meta.url);
const cmsSrc = new URL('../../../../../../', here); // nse-academy-cms/src/

test('categories match the CMS schema', () => {
  const schema = JSON.parse(readFileSync(new URL('api/article/content-types/article/schema.json', cmsSrc), 'utf8'));
  assert.deepEqual([...CATEGORIES], schema.attributes.category.enum);
});

test('slugs', () => {
  assert.equal(slugify('NSE’s 10% rule: how it works?'), 'nses-10-rule-how-it-works');
  assert.equal(slugify('  Café & Crypto  '), 'cafe-crypto');
});

test('Nairobi time is UTC+3 both ways', () => {
  assert.equal(nairobiToIso('2026-12-14T12:00'), '2026-12-14T09:00:00.000Z');
  assert.equal(isoToNairobiInput('2026-12-14T09:00:00.000Z'), '2026-12-14T12:00');
  assert.equal(nairobiToIso('tomorrow'), null);
});

test('FAQ questions are read and added', () => {
  const body = 'Intro\n\n## Frequently asked questions\n\n### One?\n\nYes.\n\n## Sources\n\n- x';
  assert.deepEqual(faqQuestions(body), ['One?']);
  const more = addFaq(body, 'Two?', 'No.');
  assert.deepEqual(faqQuestions(more), ['One?', 'Two?']);
  assert.ok(more.indexOf('### Two?') < more.indexOf('## Sources'));

  const created = addFaq('Intro\n\n## Sources\n\n- x', 'New?');
  assert.deepEqual(faqQuestions(created), ['New?']);
  assert.ok(created.indexOf('## Frequently') < created.indexOf('## Sources'));
  assert.deepEqual(faqQuestions(addFaq('', 'Only?')), ['Only?']);
  assert.equal(faqQuestions(TEMPLATE('today')).length, 1);
});

test('internal links, relative or full', () => {
  assert.deepEqual(internalLinks('[a](/blog/one) [b](https://nseacademy.co.ke/blog/two) [c](/blog/one#x) [d](https://example.com/blog/no)'), ['one', 'two']);
});

test('importing a content file', () => {
  const d = parseImport('---\ntitle: T: with colon\nslug: s\npublish: 2026-12-14T12:00:00+03:00\nexcerpt: E\ntags: a, b\ncategory: crypto\n---\nBody\n');
  assert.deepEqual(d, { body: 'Body', title: 'T: with colon', slug: 's', excerpt: 'E', tags: 'a, b', category: 'Crypto', scheduled_publish_at: '2026-12-14T09:00:00.000Z' });
  assert.deepEqual(parseImport('# Heading\n\nText'), { title: 'Heading', body: 'Text' });
  assert.equal(parseImport('---\npublish: now\n---\nB').scheduled_publish_at, undefined);
});

test('what is sent to the CMS', () => {
  const out = toApi({ ...EMPTY_DRAFT, title: ' T ', slug: 't', body: 'word '.repeat(600), tags: '  ', cover_image: { id: 7 } as any });
  assert.equal(out.title, 'T');
  assert.equal(out.tags, null);
  assert.equal(out.cover_image, 7);
  assert.equal(out.read_time_minutes, 3);
  assert.equal(readTime('short'), 2);
});

test('checks flag missing parts and bad links', () => {
  const empty = checks(EMPTY_DRAFT, {});
  assert.ok(empty.some((c) => c.level === 'block' && /title/.test(c.text)));

  const now = Date.parse('2026-12-11T00:00:00Z');
  const d = { ...EMPTY_DRAFT, title: 'T', slug: 't', excerpt: 'E', body: '# H\n[a](/blog/live) [b](/blog/later) [c](/blog/gone) [d](/blog/idle)' };
  const text = checks(d, { live: 0, later: now + 1000, idle: null }, now).map((c) => c.text).join('\n');
  assert.match(text, /later goes live after/);
  assert.match(text, /no article at \/blog\/gone/);
  assert.match(text, /idle is an unpublished draft/);
  assert.doesNotMatch(text, /\/blog\/live/);
  assert.match(text, /single-# heading/);
  assert.match(text, /No featured image/);
  assert.equal(checks(d, null, now).some((c) => /blog\//.test(c.text)), false);
});
