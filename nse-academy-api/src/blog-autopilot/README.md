# Blog autopilot

Writes the blog (the Strapi `Article` collection, seven categories) on a schedule and emails each post to the admin address
(`ADMIN_NOTIFY_EMAIL`, the same one that gets the email reports).

## How a post is made

1. **Plan** (`recipes.ts`, `plan()` in the service): decide what is due and build everything that is a number from stored data. Tables, figures, dates and
   dividend details are written by code, never by the AI.
2. **Research**: web searches (Tavily), limited to the exchange, the regulators and the business press for news posts.
3. **Write**: the AI is given the facts and the numbered sources and returns cited paragraphs as JSON.
4. **Check** (`article-verify.ts`): every paragraph must cite a real source, every number must appear in its cited sources or the facts, nothing may read as advice or
   a forecast, and no run of 12+ words may be copied from a source. A failing answer is sent back with the reasons, up to three times.
5. **Publish**: written into Strapi (`?status=published` or `draft`), recorded in `BlogAutopost`, and emailed.

If the writer never produces text that passes, a post that only needs context (Daily Update, Weekly Roundup, Market Analysis, NSE News) goes out with its
data and no web context; a post that is only context (IPO Watch, Investor Education, Stock Deep Dive) is skipped, not published bare.

## Schedule (Nairobi time)

| Category | When | Source of the numbers |
|---|---|---|
| Daily Update | weekdays from 21:10 | the published daily market report |
| Weekly Roundup | Fridays from 21:30 | the week's reports and stored closes |
| Market Analysis | Sundays from 10:00 | four weeks of reports |
| NSE News | weekdays, every 30 minutes | confirmed corporate actions (the dividend calendar) |
| IPO Watch | Mondays from 09:30 | web search only; skipped without 2 recent sources |
| Stock Deep Dive | Wednesdays from 10:00 | stored closes, CMS profile, corporate actions |
| Investor Education | Saturdays from 09:00 | a fixed topic list (`EDUCATION_TOPICS`), one a week |

Every tick is safe to repeat: `BlogAutopost` has a unique `(category, key)` and a failed post is retried at most 5 times, 25 minutes apart.

## Controls

- Admin page: Marketing, Blog autopilot. Master switch, daily cap, per-category Off / Draft / Publish, Preview (dry run) and Post now.
- Needs `CMS_WRITE_TOKEN` (a Strapi API token that can create and update articles). Until it is set the autopilot falls back to `CMS_API_TOKEN`.
- Also uses `TAVILY_API_KEY`, `OPENROUTER_API_KEY`, and optionally `BLOG_AUTOPILOT_MODEL` / `BLOG_AUTOPILOT_FALLBACK_MODELS` (default: the market report's models).
- To take a post down, unpublish the article in Strapi.
