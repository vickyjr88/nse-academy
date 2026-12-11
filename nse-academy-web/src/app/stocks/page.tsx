import TopicHub, { topicMetadata } from "@/components/TopicHub";

// Rendered per request: a copy built during deploy, when the CMS is unreachable, would list no articles.
export const dynamic = "force-dynamic";
export const metadata = topicMetadata("stocks");

export default function StocksHubPage() {
  return <TopicHub slug="stocks" />;
}
