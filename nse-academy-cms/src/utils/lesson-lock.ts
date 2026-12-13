import type { Core } from '@strapi/strapi';
import { lockStored, onSave, type LessonText } from './lesson-preview';

const LESSON = 'api::lesson.lesson';

/** Applies the preview rule to every lesson as it is created or edited. Call from `register`. */
export function lockLessonsOnSave(strapi: Core.Strapi): void {
  strapi.documents.use(async (context, next) => {
    if (context.uid !== LESSON || !['create', 'update'].includes(context.action)) return next();

    const params = context.params as { documentId?: string; data?: LessonText };
    if (!params.data) return next();
    const stored =
      context.action === 'update'
        ? await strapi.db.query(LESSON).findOne({
            where: { documentId: params.documentId, publishedAt: { $null: true } },
            select: ['is_premium', 'body_markdown', 'members_body'],
          })
        : null;
    params.data = { ...params.data, ...onSave(stored, params.data) };
    return next();
  });
}

/**
 * Locks premium lessons already in the database, drafts and published alike. Runs at every start and changes nothing
 * once done, so it also catches text written straight to the database by an import. Call from `bootstrap`.
 */
export async function lockStoredLessons(strapi: Core.Strapi): Promise<void> {
  try {
    const rows = await strapi.db.query(LESSON).findMany({
      where: { is_premium: true },
      select: ['id', 'is_premium', 'body_markdown', 'members_body', 'updatedAt'],
    });
    let locked = 0;
    for (const row of rows) {
      const change = lockStored(row);
      if (!change) continue;
      // The old date is kept, so the admin panel does not show every lesson as edited.
      await strapi.db.query(LESSON).update({ where: { id: row.id }, data: { ...change, updatedAt: row.updatedAt } });
      locked += 1;
    }
    if (locked) strapi.log.info(`[lesson-lock] moved the full text of ${locked} premium lesson rows out of public view`);
  } catch (error) {
    strapi.log.error(`[lesson-lock] FAILED, premium lesson text may still be public: ${(error as Error).message}`);
  }
}
