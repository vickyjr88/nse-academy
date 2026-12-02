import type { Metadata } from "next";
import Link from "next/link";
import PublicHeader from "@/components/PublicHeader";
import PublicFooter from "@/components/PublicFooter";
import JsonLd from "@/components/JsonLd";
import ActionList from "@/components/ActionList";
import { getCalendar } from "@/lib/corporate-actions";
import { SITE_NAME, abs, breadcrumbJsonLd, faqJsonLd } from "@/lib/seo";

export const revalidate = 600;

export const metadata: Metadata = {
  title: `NSE Dividend Calendar: Register Closing and Payment Dates | ${SITE_NAME}`,
  description: "Upcoming dividends on the Nairobi Securities Exchange: how much per share, the day the register closes and the day it is paid. Follow a stock to be reminded.",
  alternates: { canonical: "/dividends" },
  openGraph: { title: "NSE dividend calendar", description: "Dividends, the day the register closes and the day it is paid, for NSE-listed companies.", url: abs("/dividends"), type: "website", siteName: SITE_NAME },
};

const FAQS = [
  {
    q: "What does the register closing date mean?",
    a: "A company pays its dividend to the shareholders on its register on a set day. When the register closes, anyone who is not yet a shareholder misses that dividend. To qualify, you need to own the shares by then.",
  },
  {
    q: "How early must I buy to get the dividend?",
    a: "Trades on the NSE settle in three trading days, so shares bought only a day or two before the register closes may not be on it in time. Buy earlier, and check the company's own announcement for the exact last day.",
  },
  {
    q: "When is the dividend paid?",
    a: "On the payment date in the company's announcement, usually a few weeks after the register closes, to the account or CDS details you gave your broker or the share registrar.",
  },
  {
    q: "Is this investment advice?",
    a: "No. NSE Academy publishes this calendar for education. Dates and amounts come from company announcements and can change, so check the announcement itself before you act.",
  },
];

export default async function DividendCalendarPage() {
  const cal = await getCalendar();
  const upcoming = cal?.upcoming ?? [];
  const recent = cal?.recent ?? [];

  return (
    <div className="min-h-screen bg-white">
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: "Dividend calendar", path: "/dividends" }])} />
      <JsonLd data={faqJsonLd(FAQS)} />
      <PublicHeader />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-16 sm:px-6">
        <header className="mb-10">
          <p className="mb-3 text-xs font-bold uppercase tracking-widest text-emerald-700">Dividends</p>
          <h1 className="mb-4 text-balance text-4xl font-bold tracking-tight text-gray-900 md:text-5xl">NSE dividend calendar</h1>
          <p className="max-w-2xl text-lg leading-relaxed text-gray-600">
            Which companies are paying, how much per share, the day the register closes and the day the money is paid. Follow a stock and we will remind you before its register closes.
          </p>
        </header>

        <section aria-labelledby="ahead" className="mb-14">
          <h2 id="ahead" className="mb-4 text-2xl font-bold text-gray-900">Coming up</h2>
          {upcoming.length ? (
            <ActionList actions={upcoming} today={cal?.today} />
          ) : (
            <p className="rounded-2xl bg-gray-50 p-6 text-gray-600">No dividends are announced right now. This page updates when a company announces one.</p>
          )}
        </section>

        {recent.length ? (
          <section aria-labelledby="done" className="mb-14">
            <h2 id="done" className="mb-4 text-2xl font-bold text-gray-900">Recently paid or closed</h2>
            <ActionList actions={recent} follow={false} />
          </section>
        ) : null}

        <section aria-labelledby="faq" className="mb-12">
          <h2 id="faq" className="mb-6 text-2xl font-bold text-gray-900">How dividend dates work</h2>
          <div className="space-y-6">
            {FAQS.map((f) => (
              <div key={f.q}>
                <h3 className="mb-1.5 font-bold text-gray-900">{f.q}</h3>
                <p className="leading-relaxed text-gray-600">{f.a}</p>
              </div>
            ))}
          </div>
        </section>

        <p className="text-sm text-gray-500">
          Educational content, not investment advice. <Link href="/companies" className="text-emerald-700 hover:underline">Browse NSE companies</Link>
          {" · "}
          <Link href="/market-report" className="text-emerald-700 hover:underline">Read the daily market report</Link>
        </p>
      </main>
      <PublicFooter />
    </div>
  );
}
