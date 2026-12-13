import { factories } from '@strapi/strapi';

export default factories.createCoreController('api::lesson.lesson', ({ strapi }) => ({
  /**
   * The members-only text of a lesson, for the NSE API to pass on after it has checked the reader has paid.
   * `members_body` is private, so no ordinary content request returns it, and this route only answers an API token.
   */
  async members(ctx) {
    if (ctx.state.auth?.strategy?.name !== 'content-api-token') return ctx.forbidden();
    const lesson: any = await strapi.documents('api::lesson.lesson').findOne({
      documentId: ctx.params.documentId,
      status: 'published',
      populate: { module: { populate: { course: true } } },
    } as any);
    if (!lesson) return ctx.notFound();
    ctx.body = {
      data: {
        documentId: lesson.documentId,
        title: lesson.title,
        membersBody: lesson.members_body ?? null,
        courseDocumentId: lesson.module?.course?.documentId ?? null,
        // What the API needs to decide who may read it: an add-on is bought, everything else goes by plan.
        isAddon: lesson.module?.course?.is_addon === true,
        isPremium: lesson.is_premium !== false,
        tier: lesson.tier ?? null,
      },
    };
  },
}));
