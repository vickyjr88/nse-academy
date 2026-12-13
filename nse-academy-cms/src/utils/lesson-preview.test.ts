// Run with: node --experimental-strip-types --test lesson-preview.test.ts
import assert from 'node:assert/strict';
import test from 'node:test';
import { PREVIEW_LIMIT, lockStored, onSave, previewOf } from './lesson-preview.ts';

const paragraph = (n: number) => `Paragraph ${n} explains one idea about shares. It has a second sentence\nwrapped onto another line.`;
const lesson = Array.from({ length: 40 }, (_, i) => paragraph(i)).join('\n\n');

test('a preview is the opening, well short of the whole lesson', () => {
  const preview = previewOf(lesson);
  assert.ok(lesson.startsWith(preview));
  assert.ok(preview.length <= PREVIEW_LIMIT, String(preview.length));
  assert.ok(preview.endsWith('line.'));
});

test('a short lesson gives away no more than a third', () => {
  const short = lesson.slice(0, 900);
  assert.ok(previewOf(short).length <= 300);
});

test('text with no sentence or paragraph ends is cut at a word and still fits', () => {
  for (const text of ['word '.repeat(1000), 'x'.repeat(5000)]) assert.ok(previewOf(text).length <= PREVIEW_LIMIT);
});

test('a preview is never cut a second time', () => {
  for (const full of [lesson, 'word '.repeat(1000), 'x'.repeat(5000)]) {
    assert.equal(lockStored({ is_premium: true, body_markdown: previewOf(full), members_body: full }), null);
  }
});

test('stored premium text moves to the private field; free text stays', () => {
  const change = lockStored({ is_premium: true, body_markdown: lesson, members_body: null });
  assert.equal(change?.members_body, lesson);
  assert.equal(change?.body_markdown, previewOf(lesson));
  assert.equal(lockStored({ is_premium: false, body_markdown: lesson }), null);
});

test('a longer private text is never replaced by a shorter public one', () => {
  const public_ = lesson.slice(0, 1000);
  assert.equal(lockStored({ is_premium: true, body_markdown: public_, members_body: lesson })?.members_body, lesson);
});

test('saving: new premium text is locked, including a new lesson that does not say it is premium', () => {
  assert.equal(onSave(null, { body_markdown: lesson }).members_body, lesson);
  assert.equal(onSave(null, { is_premium: false, body_markdown: lesson }).members_body, undefined);
  const stored = { is_premium: true, body_markdown: previewOf(lesson), members_body: lesson };
  const rewritten = `${lesson}\n\nOne more paragraph.`;
  assert.equal(onSave(stored, { ...stored, body_markdown: rewritten }).members_body, rewritten);
});

test('saving: editing only the private text, or an unrelated field, leaves both texts alone', () => {
  const stored = { is_premium: true, body_markdown: previewOf(lesson), members_body: lesson };
  assert.deepEqual(onSave(stored, { ...stored, members_body: `${lesson} edited` }), {});
  assert.deepEqual(onSave(stored, {}), {});
});

test('saving: marking a free lesson premium locks it; making it free again restores it', () => {
  const free = { is_premium: false, body_markdown: lesson, members_body: null };
  const locked = onSave(free, { is_premium: true });
  assert.equal(locked.members_body, lesson);
  const stored = { is_premium: true, ...locked };
  assert.equal(onSave(stored, { is_premium: false }).body_markdown, lesson);
  assert.deepEqual(onSave(stored, { is_premium: false, body_markdown: 'A new free text.' }), {});
});
