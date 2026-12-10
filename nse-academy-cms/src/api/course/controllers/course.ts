import { factories } from '@strapi/strapi';

/**
 * Add-on courses (sold separately) are left out of the course list unless the caller asks with `addons=include`.
 * Apps released before add-ons existed would otherwise show them locked behind the wrong plan.
 */
export default factories.createCoreController('api::course.course', () => ({
  async find(ctx) {
    if (ctx.query.addons !== 'include') {
      const asked = ctx.query.filters as Record<string, unknown> | undefined;
      const notAddon = { $or: [{ is_addon: { $null: true } }, { is_addon: false }] };
      ctx.query.filters = asked ? { $and: [asked, notAddon] } : notAddon;
    }
    return super.find(ctx);
  },
}));
