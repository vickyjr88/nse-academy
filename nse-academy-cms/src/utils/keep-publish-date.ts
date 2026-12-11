import type { Core } from '@strapi/strapi';

const ARTICLE = 'api::article.article';

/**
 * Keeps an article's first publish date when changes to a live article are published.
 *
 * Strapi stamps the current time on every publish, which would move an edited article to the top of the blog under a new
 * date. The website shows `updatedAt` as the modified date, so nothing is lost by keeping the original. An article that
 * was unpublished and published again gets a new date.
 */
export function keepPublishDate(strapi: Core.Strapi): void {
  strapi.documents.use(async (context, next) => {
    if (context.uid !== ARTICLE || context.action !== 'publish') return next();

    const { documentId } = context.params as { documentId: string };
    const where = { documentId, publishedAt: { $notNull: true } };
    const live = await strapi.db.query(ARTICLE).findOne({ where, select: ['publishedAt'] });
    const result = await next();
    if (live?.publishedAt) {
      await strapi.db.query(ARTICLE).updateMany({ where, data: { publishedAt: live.publishedAt } });
    }
    return result;
  });
}
