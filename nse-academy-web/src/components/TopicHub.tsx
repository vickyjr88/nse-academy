import Link from "next/link";
import type { Metadata } from "next";
import PublicHeader from "@/components/PublicHeader";
import PublicFooter from "@/components/PublicFooter";
import DerivBotLabCard from "@/components/DerivBotLabCard";
import { getArticles } from "@/lib/cms";
import { getDigitalProducts } from "@/lib/dexter";
import { CHECKED_ON, CHECKED_ON_LABEL, TOPICS, type Source, type TopicSlug } from "@/lib/topics";
import type { Article } from "@/lib/cms";
import { SITE_NAME, SITE_URL, abs, breadcrumbJsonLd, faqJsonLd, jsonLdString } from "@/lib/seo";

export function topicMetadata(slug: TopicSlug): Metadata {
  const t = TOPICS[slug];
  const url = `${SITE_URL}/${t.slug}`;
  return {
    title: t.metaTitle,
    description: t.metaDescription,
    alternates: { canonical: url, types: { "application/rss+xml": "/blog/rss.xml" } },
    openGraph: { title: t.metaTitle, description: t.metaDescription, url, type: "website", siteName: SITE_NAME },
    twitter: { card: "summary_large_image", title: t.metaTitle, description: t.metaDescription },
  };
}

const date = (iso: string) =>
  new Date(iso).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });

function Facts({ facts }: { facts: { text: string; source: Source }[] }) {
  return (
    <ul className="space-y-4">
      {facts.map((f) => (
        <li key={f.text} className="text-gray-700">
          <p>{f.text}</p>
          <a href={f.source.url} target="_blank" rel="noopener noreferrer" className="text-sm text-emerald-700 hover:underline">
            Source: {f.source.label}
          </a>
        </li>
      ))}
    </ul>
  );
}

function ArticleCards({ articles }: { articles: Article[] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {articles.map((a) => (
        <article key={a.id} className="group border border-gray-100 rounded-2xl p-6 hover:border-emerald-200 hover:shadow-md transition-all">
          <Link href={`/blog/${a.slug}`} className="flex flex-col h-full">
            {a.cover_image && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={a.cover_image.url.startsWith("http") ? a.cover_image.url : `${process.env.NEXT_PUBLIC_CMS_URL}${a.cover_image.url}`}
                alt={a.cover_image.alternativeText ?? a.title}
                loading="lazy"
                className="w-full aspect-[1200/630] object-cover rounded-xl mb-4 bg-gray-100"
              />
            )}
            <h3 className="font-bold text-gray-900 text-lg leading-snug mb-2 group-hover:text-emerald-700 transition-colors">{a.title}</h3>
            {a.excerpt && <p className="text-sm text-gray-500 mb-4 flex-1">{a.excerpt}</p>}
            <p className="text-xs text-gray-400">
              <time dateTime={a.publishedAt}>{date(a.publishedAt)}</time> · {a.read_time_minutes} min read
            </p>
          </Link>
        </article>
      ))}
    </div>
  );
}

export default async function TopicHub({ slug }: { slug: TopicSlug }) {
  const t = TOPICS[slug];
  const others = Object.values(TOPICS).filter((o) => o.slug !== slug);
  const [{ articles }, ebooks] = await Promise.all([getArticles({ category: t.category, limit: 100 }), getDigitalProducts()]);
  const checkedLabel = t.checkedOnLabel ?? CHECKED_ON_LABEL;
  const tagged = (a: Article, tag: string) => (a.tags ?? []).some((x) => x.trim().toLowerCase() === tag.toLowerCase());
  const halfTags = (t.halves ?? []).map((h) => h.tag);
  const startHere = t.halves ? articles.filter((a) => !halfTags.some((tag) => tagged(a, tag))) : articles;
  const guide = ebooks.find((b) => t.ebookMatch.test(b.name)) ?? null;

  const jsonLd = [
    breadcrumbJsonLd([{ name: "Home", path: "/" }, { name: t.heading, path: `/${t.slug}` }]),
    faqJsonLd([{ q: t.question, a: t.answer }, ...t.faqs]),
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: t.heading,
      url: abs(`/${t.slug}`),
      description: t.metaDescription,
      inLanguage: "en-KE",
      dateModified: articles[0]?.publishedAt ?? CHECKED_ON,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      mainEntity: {
        "@type": "ItemList",
        itemListElement: articles.map((a, i) => ({ "@type": "ListItem", position: i + 1, name: a.title, url: abs(`/blog/${a.slug}`) })),
      },
    },
  ];

  return (
    <div className="min-h-screen bg-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }} />
      <PublicHeader />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-12">
        <nav className="flex items-center gap-2 text-sm text-gray-400 mb-8" aria-label="breadcrumb">
          <Link href="/" className="hover:text-gray-600">Home</Link>
          <span>/</span>
          <span className="text-gray-600">{t.heading}</span>
        </nav>

        <header className="max-w-3xl">
          <h1 className="text-4xl font-bold text-gray-900 mb-8">{t.heading}</h1>
          <h2 className="text-xl font-bold text-gray-900 mb-2">{t.question}</h2>
          <p className="text-lg text-gray-600 leading-relaxed">{t.answer}</p>
        </header>

        <section aria-label="Key facts" className="mt-10 bg-emerald-50 border border-emerald-100 rounded-3xl p-6 sm:p-8">
          <h2 className="text-lg font-bold text-gray-900 mb-4">Key facts, checked {checkedLabel}</h2>
          <Facts facts={t.facts} />
        </section>

        {t.halves ? (
          <>
            <nav aria-label="Sections" className="mt-10 flex flex-wrap gap-3">
              {t.halves.map((h) => (
                <a key={h.id} href={`#${h.id}`} className="rounded-full border border-emerald-200 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">
                  {h.heading}
                </a>
              ))}
            </nav>
            {startHere.length > 0 && (
              <section className="mt-16">
                <h2 className="text-2xl font-bold text-gray-900 mb-6">Start here</h2>
                <ArticleCards articles={startHere} />
              </section>
            )}
            {t.halves.map((h) => {
              const items = articles.filter((a) => tagged(a, h.tag));
              return (
                <section key={h.id} id={h.id} className="mt-16 scroll-mt-24">
                  <h2 className="text-2xl font-bold text-gray-900 mb-3">{h.heading}</h2>
                  <p className="text-gray-600 max-w-3xl mb-6">{h.intro}</p>
                  <div className="rounded-3xl border border-gray-200 p-6 sm:p-8 mb-8">
                    <h3 className="text-lg font-bold text-gray-900 mb-4">What the sources say, checked {checkedLabel}</h3>
                    <Facts facts={h.facts} />
                  </div>
                  {items.length > 0 && <ArticleCards articles={items} />}
                  {h.derivCard && <DerivBotLabCard placement="derivatives_hub" variant="compact" />}
                </section>
              );
            })}
          </>
        ) : (
          <section className="mt-16">
            <h2 className="text-2xl font-bold text-gray-900 mb-6">{t.guidesHeading}</h2>
            {articles.length === 0 ? <p className="text-gray-500">The first articles are on their way.</p> : <ArticleCards articles={articles} />}
          </section>
        )}

        {t.tools && (
          <section className="mt-16">
            <h2 className="text-2xl font-bold text-gray-900 mb-6">Tools for NSE investors</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {t.tools.map((tool) => (
                <Link key={tool.href} href={tool.href} className="group rounded-2xl border border-gray-200 p-5 hover:border-emerald-300 hover:shadow-md transition-all">
                  <h3 className="font-bold text-gray-900 mb-1 group-hover:text-emerald-700">{tool.title}</h3>
                  <p className="text-sm text-gray-500">{tool.text}</p>
                </Link>
              ))}
            </div>
          </section>
        )}

        {guide && (
          <aside className="mt-16 bg-gradient-to-br from-emerald-700 to-emerald-900 rounded-3xl p-8 text-white flex flex-col sm:flex-row items-center gap-6">
            {guide.thumbnail && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={guide.thumbnail} alt={guide.name} className="w-40 rounded-xl shrink-0" />
            )}
            <div className="flex-1 text-center sm:text-left">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-200 mb-2">The full guide</p>
              <h2 className="text-xl font-bold mb-4">{guide.name}</h2>
              <Link href={`/ebooks/buy/${guide.id}`} className="inline-block bg-white text-emerald-800 font-bold px-6 py-3 rounded-xl hover:bg-emerald-50 transition-colors text-sm">
                Get it for KSh {guide.price.toLocaleString("en-KE")}
              </Link>
            </div>
          </aside>
        )}

        {slug === "forex" && <DerivBotLabCard placement="forex_hub" variant="compact" />}

        <section className="mt-16 max-w-3xl">
          <h2 className="text-2xl font-bold text-gray-900 mb-6">Frequently asked questions</h2>
          <div className="space-y-6">
            {t.faqs.map((f) => (
              <div key={f.q}>
                <h3 className="font-bold text-gray-900 mb-1">{f.q}</h3>
                <p className="text-gray-600">{f.a}</p>
              </div>
            ))}
          </div>
        </section>

        <p className="mt-16 text-sm text-gray-500 border-t border-gray-100 pt-6 max-w-3xl">
          This is education, not investment, legal or tax advice. Investing and trading can lose some or all of your money, and
          the rules change. Check the official source before you act. See also{" "}
          {others.map((o) => (
            <span key={o.slug}>
              <Link href={`/${o.slug}`} className="text-emerald-700 hover:underline">{o.heading}</Link>,{" "}
            </span>
          ))}
          and{" "}
          <Link href="/blog" className="text-emerald-700 hover:underline">the NSE Academy blog</Link>.
        </p>
      </main>

      <PublicFooter />
    </div>
  );
}
