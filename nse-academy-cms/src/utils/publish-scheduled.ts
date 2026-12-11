import type { Core } from '@strapi/strapi';

const ARTICLE = 'api::article.article';

/**
 * Publishes draft articles whose "scheduled_publish_at" time has arrived.
 *
 * The time is cleared BEFORE publishing, so an article that an editor later unpublishes stays unpublished instead of
 * coming back on the next run. If publishing fails the time is put back and the next run tries again. An article that
 * is already published is only tidied: scheduling never republishes over live text.
 */
export async function publishDueArticles(strapi: Core.Strapi, now: Date = new Date()): Promise<number> {
  const articles: any = strapi.documents(ARTICLE);
  const due = await articles.findMany({
    status: 'draft',
    filters: { scheduled_publish_at: { $notNull: true, $lte: now.toISOString() } },
    sort: { scheduled_publish_at: 'asc' },
    limit: 20,
  });

  let published = 0;
  for (const draft of due) {
    const { documentId, scheduled_publish_at: at, title } = draft;
    try {
      const live = await articles.findOne({ documentId, status: 'published' });
      await articles.update({ documentId, data: { scheduled_publish_at: null } });
      if (live) continue;
      await articles.publish({ documentId });
      published += 1;
      strapi.log.info(`Published the scheduled article "${title}"`);
    } catch (error) {
      strapi.log.error(`Could not publish the scheduled article "${title}": ${(error as Error).message}`);
      await articles.update({ documentId, data: { scheduled_publish_at: at } }).catch(() => undefined);
    }
  }
  return published;
}
