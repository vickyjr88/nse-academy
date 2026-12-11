import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Courses | NSE Academy",
  description: "Learn to invest on the Nairobi Securities Exchange, from your first trade to a diversified portfolio.",
};

export default function LearnLayout({ children }: { children: React.ReactNode }) {
  return children;
}
