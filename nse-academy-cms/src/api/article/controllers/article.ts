import { factories } from '@strapi/strapi';

/**
 * Only a request carrying an API token may ask for drafts. Without this, anyone could add ?status=draft and read
 * articles that are waiting for their scheduled time.
 */
function publishedOnlyForVisitors(ctx: any) {
  if (ctx.state.auth?.strategy?.name !== 'content-api-token') ctx.query = { ...ctx.query, status: 'published' };
}

export default factories.createCoreController('api::article.article', () => ({
  async find(ctx) {
    publishedOnlyForVisitors(ctx);
    return super.find(ctx);
  },
  async findOne(ctx) {
    publishedOnlyForVisitors(ctx);
    return super.findOne(ctx);
  },
}));
