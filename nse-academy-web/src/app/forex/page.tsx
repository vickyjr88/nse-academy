import TopicHub, { topicMetadata } from "@/components/TopicHub";

export const revalidate = 60;
export const metadata = topicMetadata("forex");

export default function ForexPage() {
  return <TopicHub slug="forex" />;
}
