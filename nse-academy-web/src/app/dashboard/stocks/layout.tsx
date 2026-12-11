import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Stock Advisor | NSE Academy",
  description: "NSE shares matched to your investor profile, for Premium members.",
};

export default function StocksLayout({ children }: { children: React.ReactNode }) {
  return children;
}
