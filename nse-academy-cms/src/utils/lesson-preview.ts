/**
 * Keeps paid lesson text out of public view.
 *
 * `body_markdown` is served to anyone, so for a premium lesson it only ever holds a short preview. The full text lives in
 * the private `members_body`, which the NSE API hands out after checking the reader's plan (or add-on purchase). This
 * file has no imports, so it can be tested on its own.
 */

/** A premium lesson's public text is never longer than this. Anything longer is taken to be the full lesson. */
export const PREVIEW_LIMIT = 600;

export interface LessonText {
  is_premium?: boolean | null;
  body_markdown?: string | null;
  members_body?: string | null;
}

/** The opening of a lesson: whole paragraphs or sentences, at most a third of it and always under the limit. */
export function previewOf(full: string): string {
  const text = full.replace(/\r\n/g, '\n').trim();
  // Comfortably under the limit, so a preview is never mistaken for a full lesson and cut again.
  const limit = Math.min(PREVIEW_LIMIT - 10, Math.floor(text.length / 3));
  const cut = text.slice(0, limit);
  const paragraph = cut.lastIndexOf('\n\n');
  if (paragraph >= limit / 2) return cut.slice(0, paragraph).trim();
  const sentence = Math.max(...['. ', '.\n', '? ', '?\n', '! ', '!\n'].map((end) => cut.lastIndexOf(end)));
  if (sentence >= limit / 3) return cut.slice(0, sentence + 1).trim();
  const space = cut.search(/\s\S*$/);
  return `${cut.slice(0, space > 0 ? space : limit).trim()}…`;
}

/**
 * The change a lesson already in the database needs, or null when its full text is not public. If both fields hold long
 * text, the longer is kept as the full lesson, so this can never throw away more than it keeps.
 */
export function lockStored(row: LessonText): { body_markdown: string; members_body: string } | null {
  const body = row.body_markdown ?? '';
  if (!row.is_premium || body.length <= PREVIEW_LIMIT) return null;
  const kept = row.members_body ?? '';
  const full = kept.length > body.length ? kept : body;
  return { members_body: full, body_markdown: previewOf(full) };
}

/**
 * The extra fields to write when a lesson is saved. `stored` is the lesson before the save (null for a new one) and
 * `changes` is what is being saved.
 */
export function onSave(stored: LessonText | null, changes: LessonText): Partial<LessonText> {
  const next = { ...stored, ...changes };
  // New lessons are premium unless said otherwise, as the content type's default has it.
  const premium = next.is_premium ?? true;
  const body = next.body_markdown ?? '';

  if (premium) {
    // Long text typed into the public field is the new full lesson.
    return body.length > PREVIEW_LIMIT ? { members_body: body, body_markdown: previewOf(body) } : {};
  }
  // A lesson made free gets its whole text back, unless the public text has been rewritten in the meantime.
  const wasPreview = stored?.is_premium && stored.members_body && body === previewOf(stored.members_body);
  return wasPreview ? { body_markdown: next.members_body ?? stored.members_body } : {};
}
