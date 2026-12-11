import TopicHub, { topicMetadata } from "@/components/TopicHub";

export const revalidate = 60;
export const metadata = topicMetadata("crypto");

export default function CryptoPage() {
  return <TopicHub slug="crypto" />;
}
