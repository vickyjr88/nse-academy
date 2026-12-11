// Loads the stock investing and trading posts into the CMS: "publish: now" posts go live, dated ones wait as drafts until the CMS
// publishes them. A post that already exists (same slug) is left exactly as it is, so running this again is safe.
//
//   CMS_URL=http://cms:1337 CMS_API_TOKEN=... node publish.mjs [--dry-run]
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dryRun = process.argv.includes('--dry-run');
const CMS = (process.env.CMS_URL || 'http://localhost:1337').replace(/\/$/, '');
const TOKEN = process.env.CMS_WRITE_TOKEN || process.env.CMS_API_TOKEN;

function read(category) {
  return readdirSync(here)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((file) => {
      const match = readFileSync(join(here, file), 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
      if (!match) throw new Error(`${file}: no front matter`);
      const meta = Object.fromEntries(match[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1).trim()]));
      const body = match[2].trim();
      const at = meta.publish === 'now' ? 0 : Date.parse(meta.publish);
      if (!meta.title || !meta.slug || !meta.excerpt || Number.isNaN(at)) throw new Error(`${file}: missing or bad front matter`);
      return { ...meta, body, category, at, readTime: Math.max(2, Math.ceil(body.split(/\s+/).length / 200)) };
    });
}

const posts = read('Investor Education').sort((a, b) => a.at - b.at);

const bySlug = new Map(posts.map((p) => [p.slug, p]));
if (bySlug.size !== posts.length) throw new Error('Two posts share a slug');

// A link may point to another post here that is live no later than this one, or to an article already on the site.
async function isLive(slug) {
  const res = await fetch(`${CMS}/api/articles?filters[slug][$eq]=${slug}&fields[0]=slug`, {
    headers: TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {},
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`CMS ${res.status} while checking the link to /blog/${slug}`);
  return ((await res.json()).data?.length ?? 0) > 0;
}

for (const p of posts) {
  for (const [, slug] of p.body.matchAll(/\]\(\/blog\/([a-z0-9-]+)\)/g)) {
    const target = bySlug.get(slug);
    if (target) {
      if (target.at > p.at) throw new Error(`${p.slug} links to /blog/${slug}, which will not be live yet`);
    } else if (!(await isLive(slug))) {
      throw new Error(`${p.slug} links to /blog/${slug}, which is not on the site`);
    }
  }
}

async function call(path, init = {}) {
  const res = await fetch(`${CMS}/api/${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    signal: AbortSignal.timeout(30_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`CMS ${res.status} on ${path.split('?')[0]}: ${json.error?.message ?? 'no reason given'}`);
  return json;
}

if (!dryRun && !TOKEN) throw new Error('Set CMS_API_TOKEN or CMS_WRITE_TOKEN');

for (const p of posts) {
  const when = p.at === 0 ? 'now' : p.publish;
  if (dryRun) {
    console.log(`${when.padEnd(26)} ${p.category.padEnd(18)} ${p.title}`);
    continue;
  }
  const found = await call(`articles?filters[slug][$eq]=${p.slug}&status=draft&fields[0]=slug`);
  if (found.data?.length) {
    console.log(`kept      ${p.slug} (already there)`);
    continue;
  }
  await call(`articles?status=${p.at === 0 ? 'published' : 'draft'}`, {
    method: 'POST',
    body: JSON.stringify({
      data: {
        title: p.title,
        slug: p.slug,
        excerpt: p.excerpt,
        body: p.body,
        category: p.category,
        author_name: 'NSE Academy',
        read_time_minutes: p.readTime,
        tags: p.tags,
        is_premium: false,
        scheduled_publish_at: p.at === 0 ? null : new Date(p.at).toISOString(),
      },
    }),
  });
  console.log(`${p.at === 0 ? 'published' : 'scheduled'} ${p.slug} (${when})`);
}
