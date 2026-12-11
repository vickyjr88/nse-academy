import type { Core } from '@strapi/strapi';
import { publishDueArticles } from '../src/utils/publish-scheduled';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Server => ({
  host: env('HOST', '0.0.0.0'),
  port: env.int('PORT', 1337),
  url: env('PUBLIC_URL', 'https://admin.nseacademy.co.ke'),
  app: {
    keys: env.array('APP_KEYS'),
  },
  proxy: true,
  // Articles with a "scheduled_publish_at" time go live on their own, checked every five minutes.
  cron: {
    enabled: true,
    tasks: {
      publishScheduledArticles: {
        task: async ({ strapi }: { strapi: Core.Strapi }) => {
          await publishDueArticles(strapi);
        },
        options: { rule: '*/5 * * * *' },
      },
    },
  },
});

export default config;
