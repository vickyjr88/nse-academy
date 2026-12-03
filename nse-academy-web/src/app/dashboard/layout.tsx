"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import FeatureTour from "@/components/FeatureTour";
import AndroidAppLink from "@/components/AndroidAppLink";
import MarketTicker from "@/components/MarketTicker";
import { NotificationBell } from "@/components/NotificationBell";
import { identifyUser, resetIdentity, trackEvent } from "@/lib/analytics";
import { requestFeatureTour } from "@/lib/feature-tour";

function HamburgerIcon({ open }: { open: boolean }) {
  return (
    <div className="flex flex-col justify-center items-center w-8 h-8 gap-1.5">
      <span className={`block h-0.5 w-5 bg-gray-700 transition-transform duration-200 ${open ? "translate-y-2 rotate-45" : ""}`} />
      <span className={`block h-0.5 w-5 bg-gray-700 transition-opacity duration-200 ${open ? "opacity-0" : ""}`} />
      <span className={`block h-0.5 w-5 bg-gray-700 transition-transform duration-200 ${open ? "-translate-y-2 -rotate-45" : ""}`} />
    </div>
  );
}

const navItems = [
  { label: "Dashboard", href: "/dashboard", icon: "🏠", tour: "nav-dashboard" },
  { label: "My Profile", href: "/dashboard/profile", icon: "🎯", tour: "nav-profile" },
  { label: "Learn", href: "/dashboard/learn", icon: "📚", tour: "nav-learn" },
  { label: "Open Broker Account", href: "/dashboard/brokers", icon: "🏦", tour: "nav-brokers" },
  { label: "Stock Advisor", href: "/dashboard/stocks", icon: "📈", tour: "nav-stocks" },
  { label: "Watchlist", href: "/dashboard/watchlist", icon: "⭐", tour: "nav-watchlist" },
  { label: "Trade Journal", href: "/dashboard/journal", icon: "📓", tour: "nav-journal" },
  { label: "Price Alerts", href: "/dashboard/alerts", icon: "🔔", tour: "nav-alerts" },
  { label: "Research", href: "/dashboard/research", icon: "🔬", tour: "nav-research" },
  { label: "Glossary", href: "/dashboard/glossary", icon: "💡", tour: "nav-glossary" },
  { label: "Refer Friends", href: "/dashboard/referrals", icon: "🎁", tour: "nav-referrals" },
  { label: "My Downloads", href: "/dashboard/downloads", icon: "⬇️", tour: "nav-downloads" },
  { label: "Account", href: "/dashboard/account", icon: "⚙️", tour: "nav-account" },
  { label: "Subscription", href: "/dashboard/billing", icon: "💳", tour: "nav-billing" },
  { label: "Corporate", href: "/dashboard/corporate", icon: "🏢", tour: "nav-corporate" },
  { label: "Financial Advisors", href: "/dashboard/advisors", icon: "🧑‍💼", tour: "nav-advisors" },
  { label: "Insights", href: "/dashboard/insights", icon: "💡", tour: "nav-insights" },
  { label: "Advisor Workspace", href: "/dashboard/advisor", icon: "🗂️", tour: "nav-advisor" },
];

const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/dashboard/profile": "My Profile",
  "/dashboard/learn": "Learn",
  "/dashboard/brokers": "Open Broker Account",
  "/dashboard/stocks": "Stock Advisor",
  "/dashboard/journal": "Trade Journal",
  "/dashboard/alerts": "Price Alerts",
  "/dashboard/journal/trades": "My Trades",
  "/dashboard/journal/performance": "Portfolio Performance",
  "/dashboard/journal/allocation": "Portfolio Allocation",
  "/dashboard/research": "Research",
  "/dashboard/glossary": "Glossary",
  "/dashboard/referrals": "Refer Friends",
  "/dashboard/downloads": "My Downloads",
  "/dashboard/account": "Account",
  "/dashboard/billing": "Subscription",
  "/dashboard/corporate": "Corporate",
  "/dashboard/advisors": "Financial Advisors",
  "/dashboard/insights": "Insights",
  "/dashboard/advisor": "Advisor Workspace",
};

interface User {
  id: string;
  email: string;
  name: string;
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [tourActive, setTourActive] = useState(false);
  const [mobilePath, setMobilePath] = useState(pathname);
  const handleTourActive = useCallback((next: boolean) => {
    setTourActive(next);
  }, []);

  // Close the phone drawer when the route changes, before paint.
  if (pathname !== mobilePath) {
    setMobilePath(pathname);
    setMobileOpen(false);
  }

  // The tour and the phone drawer both cover the page, so lock scroll for either.
  useEffect(() => {
    document.body.style.overflow = mobileOpen || tourActive ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [mobileOpen, tourActive]);

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    if (!token) {
      const returnTo = window.location.pathname + window.location.search;
      router.push(`/auth/login?redirectTo=${encodeURIComponent(returnTo)}`);
      return;
    }
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.statusCode === 401) {
          const returnTo = window.location.pathname + window.location.search;
          router.push(`/auth/login?redirectTo=${encodeURIComponent(returnTo)}`);
        } else {
          setUser(data);
          // Belt-and-braces: re-identify on every dashboard visit so users
          // who stay logged in across sessions still get correct PostHog
          // identity even if the login-time identify was never fired.
          if (data?.id) {
            identifyUser(data.id, {
              email: data.email,
              role: data.role,
              name: data.name,
              subscription_tier: data?.subscription?.tier ?? "free",
            });
          }
        }
      })
      .catch(() => {
        const returnTo = window.location.pathname + window.location.search;
        router.push(`/auth/login?redirectTo=${encodeURIComponent(returnTo)}`);
      })
      .finally(() => setLoading(false));
  }, [router]);

  function handleLogout() {
    trackEvent("auth_logout");
    resetIdentity();
    localStorage.removeItem("access_token");
    router.push("/");
  }

  const navContent = (
    <>
      <nav data-tour="sidebar" className="flex-1 min-h-0 overflow-y-auto px-4 py-6 space-y-1">
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              data-tour={item.tour}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                isActive
                  ? "bg-emerald-50 text-emerald-800 font-semibold"
                  : "text-gray-600 hover:bg-gray-50 hover:text-gray-900"
              }`}
            >
              <span>{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="p-4 border-t border-gray-100 space-y-3">
        <AndroidAppLink placement="dashboard_sidebar" variant="card" />
        <button
          onClick={handleLogout}
          className="w-full text-left px-3 py-2 text-sm text-gray-500 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors"
        >
          🚪 Log out
        </button>
      </div>
    </>
  );

  return (
    <>
    <div className="min-h-screen bg-gray-50" inert={tourActive ? true : undefined}>
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-64 flex-col bg-white border-r border-gray-100 fixed inset-y-0">
        <div className="h-16 flex items-center px-6 border-b border-gray-100">
          <Link href="/" className="font-bold text-lg text-emerald-700">
            NSE Academy
          </Link>
        </div>
        {navContent}
      </aside>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Mobile Drawer */}
      <aside
        className={`fixed top-0 left-0 h-full w-72 bg-white z-50 flex flex-col shadow-2xl transition-transform duration-300 md:hidden ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-16 flex items-center justify-between px-6 border-b border-gray-100">
          <Link href="/" className="font-bold text-lg text-emerald-700">
            NSE Academy
          </Link>
          <button
            onClick={() => setMobileOpen(false)}
            className="text-gray-400 hover:text-gray-600 text-2xl leading-none"
            aria-label="Close menu"
          >
            ×
          </button>
        </div>
        {navContent}
      </aside>

      {/* Main content */}
      <main className="md:ml-64 flex flex-col min-h-screen">
        {/* Ticker at the absolute top of the main area */}
        <div className="sticky top-0 z-20" data-tour="ticker">
          <MarketTicker />
        </div>

        {/* Top bar */}
        <div className="h-16 bg-white border-b border-gray-100 flex items-center justify-between gap-3 px-4 md:px-6 sticky top-10 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen((v) => !v)}
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileOpen}
              className="md:hidden shrink-0 p-1 rounded-lg hover:bg-gray-100 transition-colors"
            >
              <HamburgerIcon open={mobileOpen} />
            </button>
            <h1 className="font-semibold text-gray-900 truncate">
              {PAGE_TITLES[pathname] || "Dashboard"}
            </h1>
          </div>
          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            {user && (
              <button
                type="button"
                data-tour="tour-replay"
                onClick={() => requestFeatureTour("header")}
                className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-50"
              >
                Tour
              </button>
            )}
            {user && <NotificationBell />}
            {user ? (
              <span className="text-sm text-gray-500 max-w-[34vw] sm:max-w-[12rem] truncate">
                Hello, {user.name.split(" ")[0]} 👋
              </span>
            ) : loading ? (
              <span className="text-sm text-gray-300 animate-pulse">Loading…</span>
            ) : null}
          </div>
        </div>

        <div className="p-4 md:p-6">
          {children}
        </div>
      </main>
    </div>
    <FeatureTour
      userId={user?.id ?? null}
      mobileNavOpen={mobileOpen}
      setMobileNavOpen={setMobileOpen}
      onActiveChange={handleTourActive}
    />
    </>
  );
}
