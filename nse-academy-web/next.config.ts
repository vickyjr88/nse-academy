import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The shop is /store. /ebooks is what people type and share, so it lands there too.
  async redirects() {
    return [
      { source: "/ebooks", destination: "/store", permanent: false },
      { source: "/ebooks/buy", destination: "/store", permanent: false },
    ];
  },
  async rewrites() {
    return [
      { source: "/stocks", destination: "/dashboard/stocks" },
      { source: "/account", destination: "/dashboard/account" },
      { source: "/billing", destination: "/dashboard/billing" },
      { source: "/profile", destination: "/dashboard/profile" },
      { source: "/learn", destination: "/dashboard/learn" },
      { source: "/learn/:path*", destination: "/dashboard/learn/:path*" },
      { source: "/glossary", destination: "/dashboard/glossary" },
    ];
  },
};

export default nextConfig;
