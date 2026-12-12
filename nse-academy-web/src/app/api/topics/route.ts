import { CHECKED_ON, CHECKED_ON_LABEL, TOPICS } from "@/lib/topics";

// The Stocks, Forex and Crypto hubs as data, so the mobile app shows the same checked facts as the website and a
// correction here reaches both. Built with the site: the content only changes with a deploy.
export const dynamic = "force-static";

export function GET() {
  return Response.json({
    checkedOn: CHECKED_ON,
    checkedOnLabel: CHECKED_ON_LABEL,
    topics: Object.values(TOPICS).map((t) => ({
      slug: t.slug,
      category: t.category,
      heading: t.heading,
      guidesHeading: t.guidesHeading,
      question: t.question,
      answer: t.answer,
      facts: t.facts,
      faqs: t.faqs,
      tools: t.tools ?? [],
      ebookMatch: t.ebookMatch.source,
    })),
  });
}
