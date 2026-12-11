import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import PublicHeader from "@/components/PublicHeader";
import PublicFooter from "@/components/PublicFooter";
import ShareArticle from "@/components/ShareArticle";
import { TrackedLink } from "@/components/TrackedLink";
import { getArticleBySlug, getAllArticleSlugs, getArticles } from "@/lib/cms";
import { getDigitalProducts } from "@/lib/dexter";
import { SITE_URL, abs, breadcrumbJsonLd, faqJsonLd, jsonLdString } from "@/lib/seo";
import { TOPICS, topicForCategory } from "@/lib/topics";
import { faqFromMarkdown } from "@/lib/faq-section";

// ---------------------------------------------------------------------------
// Static generation
// ---------------------------------------------------------------------------

export async function generateStaticParams() {
  const slugs = await getAllArticleSlugs();
  return slugs.map((slug) => ({ slug }));
}

export const revalidate = 60;

// ---------------------------------------------------------------------------
// Dynamic SEO metadata
// ---------------------------------------------------------------------------

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);
  if (!article) return { title: "Article Not Found | NSE Academy" };

  const siteUrl = SITE_URL;
  const canonicalUrl = `${siteUrl}/blog/${article.slug}`;
  const ogImage =
    article.og_image_url ||
    (article.cover_image?.url.startsWith("http")
      ? article.cover_image.url
      : article.cover_image?.url
      ? `${process.env.NEXT_PUBLIC_CMS_URL}${article.cover_image.url}`
      : `${siteUrl}/opengraph-image`);

  const description = article.excerpt ?? article.body.slice(0, 160).replace(/[#*\n]/g, " ").trim();

  return {
    title: `${article.title} | NSE Academy Blog`,
    description,
    authors: [{ name: article.author_name }],
    openGraph: {
      title: article.title,
      description,
      url: canonicalUrl,
      type: "article",
      siteName: "NSE Academy",
      publishedTime: article.publishedAt,
      modifiedTime: article.updatedAt,
      authors: [article.author_name],
      tags: article.tags ?? [article.category],
      images: ogImage ? [{ url: ogImage, width: 1200, height: 630, alt: article.title }] : [],
    },
    twitter: {
      card: "summary_large_image",
      title: article.title,
      description,
      images: ogImage ? [ogImage] : [],
    },
    alternates: {
      canonical: canonicalUrl,
    },
  };
}

// ---------------------------------------------------------------------------
// JSON-LD structured data
// ---------------------------------------------------------------------------

function ArticleJsonLd({ article }: { article: Awaited<ReturnType<typeof getArticleBySlug>> }) {
  if (!article) return null;

  const siteUrl = SITE_URL;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: article.title,
    description: article.excerpt ?? article.body.slice(0, 160).replace(/[#*\n]/g, " ").trim(),
    url: `${siteUrl}/blog/${article.slug}`,
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    inLanguage: "en-KE",
    isAccessibleForFree: true,
    author:
      article.author_name === "NSE Academy"
        ? { "@type": "Organization", name: "NSE Academy", url: siteUrl }
        : { "@type": "Person", name: article.author_name },
    publisher: {
      "@type": "Organization",
      name: "NSE Academy",
      url: siteUrl,
      logo: { "@type": "ImageObject", url: abs("/icon.png") },
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": `${siteUrl}/blog/${article.slug}` },
    keywords: article.tags?.join(", ") ?? article.category,
    articleSection: article.category,
    ...(article.cover_image && {
      image: article.cover_image.url.startsWith("http")
        ? article.cover_image.url
        : `${process.env.NEXT_PUBLIC_CMS_URL}${article.cover_image.url}`,
    }),
  };

  const topic = topicForCategory(article.category);
  const faqs = faqFromMarkdown(article.body);
  const graph = [
    jsonLd,
    breadcrumbJsonLd([
      { name: "Home", path: "/" },
      topic ? { name: topic.heading, path: `/${topic.slug}` } : { name: "Blog", path: "/blog" },
      { name: article.title, path: `/blog/${article.slug}` },
    ]),
    ...(faqs.length ? [faqJsonLd(faqs)] : []),
  ];

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdString(graph) }} />;
}

// ---------------------------------------------------------------------------
// Category colour helper
// ---------------------------------------------------------------------------

const CATEGORY_COLORS: Record<string, string> = {
  "NSE News": "bg-blue-50 text-blue-700",
  "Weekly Roundup": "bg-violet-50 text-violet-700",
  "Daily Update": "bg-amber-50 text-amber-700",
  "Market Analysis": "bg-emerald-50 text-emerald-700",
  "Stock Deep Dive": "bg-teal-50 text-teal-700",
  "IPO Watch": "bg-orange-50 text-orange-700",
  "Investor Education": "bg-indigo-50 text-indigo-700",
  Forex: "bg-sky-50 text-sky-700",
  Crypto: "bg-rose-50 text-rose-700",
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-KE", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [article, ebooks] = await Promise.all([getArticleBySlug(slug), getDigitalProducts()]);

  if (!article) notFound();

  // Forex and crypto articles link to their own hub, related posts and guide; the NSE offers do not belong on them.
  const topic = topicForCategory(article.category);
  const { articles: related } = await getArticles({ category: topic?.category, limit: 4 });
  const relatedArticles = related.filter((a) => a.slug !== article.slug).slice(0, 3);
  const featuredEbook = topic
    ? ebooks.find((b) => topic.ebookMatch.test(b.name)) ?? null
    : ebooks.find((b) => /complete\s+investor/i.test(b.name)) ?? ebooks[0] ?? null;

  const siteUrl = SITE_URL;
  const shareUrl = `${siteUrl}/blog/${article.slug}`;
  const shareExcerpt =
    article.excerpt ?? article.body.slice(0, 160).replace(/[#*\n]/g, " ").trim();

  return (
    <>
      <ArticleJsonLd article={article} />

      <div className="min-h-screen bg-white">
        {/* Nav */}
        <PublicHeader />

        <main>
          {/* Cover image */}
          {article.cover_image && (
            <div className="max-w-4xl mx-auto sm:px-6 sm:pt-8">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  article.cover_image.url.startsWith("http")
                    ? article.cover_image.url
                    : `${process.env.NEXT_PUBLIC_CMS_URL}${article.cover_image.url}`
                }
                alt={article.cover_image.alternativeText ?? article.title}
                width={1200}
                height={630}
                className="w-full h-auto aspect-[1200/630] object-cover sm:rounded-3xl bg-gray-100"
              />
            </div>
          )}

          {/* Article container */}
          <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
            {/* Breadcrumb */}
            <nav className="flex items-center gap-2 text-sm text-gray-400 mb-8" aria-label="breadcrumb">
              <Link href="/" className="hover:text-gray-600">Home</Link>
              <span>/</span>
              <Link href={topic ? `/${topic.slug}` : "/blog"} className="hover:text-gray-600">{topic ? topic.heading : "Blog"}</Link>
              <span>/</span>
              <span className="text-gray-600 truncate max-w-xs">{article.title}</span>
            </nav>

            {/* Sponsored disclosure banner */}
            {article.is_sponsored && (
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 mb-6">
                <div className="flex items-center gap-3">
                  {article.sponsor_logo_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={article.sponsor_logo_url} alt={article.sponsor_name ?? "Sponsor"} className="h-8 w-auto object-contain" />
                  )}
                  <div>
                    <p className="text-xs font-bold text-amber-700 uppercase tracking-wide">Sponsored Content</p>
                    {article.sponsor_name && (
                      <p className="text-sm text-gray-700">Presented by <span className="font-semibold">{article.sponsor_name}</span></p>
                    )}
                  </div>
                </div>
                {article.sponsor_url && (
                  <a
                    href={article.sponsor_url}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    className="shrink-0 text-xs font-semibold bg-amber-600 text-white px-4 py-2 rounded-xl hover:bg-amber-700 transition-colors"
                  >
                    {article.sponsor_cta ?? "Learn more"} →
                  </a>
                )}
              </div>
            )}

            {/* Category */}
            <span className={`inline-block text-xs font-bold px-3 py-1 rounded-full mb-4 ${CATEGORY_COLORS[article.category] ?? "bg-gray-100 text-gray-600"}`}>
              {article.category}
            </span>

            {/* Title */}
            <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 leading-tight mb-6">
              {article.title}
            </h1>

            {/* Meta */}
            <div className="flex flex-wrap items-center gap-4 text-sm text-gray-400 pb-8 border-b border-gray-100 mb-8">
              <span className="font-medium text-gray-600">{article.author_name}</span>
              <span>·</span>
              <time dateTime={article.publishedAt}>{formatDate(article.publishedAt)}</time>
              <span>·</span>
              <span>{article.read_time_minutes} min read</span>
              {article.tags && article.tags.length > 0 && (
                <>
                  <span>·</span>
                  <div className="flex flex-wrap gap-1">
                    {article.tags.map((tag) => (
                      <span key={tag} className="bg-gray-100 text-gray-500 px-2 py-0.5 rounded text-xs">
                        #{tag}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Share - top */}
            <ShareArticle
              url={shareUrl}
              title={article.title}
              excerpt={shareExcerpt}
              slug={article.slug}
              category={article.category}
              variant="inline"
            />

            {/* Body */}
            <article className="prose prose-gray prose-lg max-w-none mt-8 prose-headings:font-bold prose-headings:text-gray-900 prose-a:text-emerald-700 prose-a:no-underline hover:prose-a:underline prose-strong:text-gray-900 prose-blockquote:border-emerald-500 prose-blockquote:bg-emerald-50 prose-blockquote:py-1 prose-blockquote:rounded-r-lg prose-code:text-emerald-700 prose-code:bg-emerald-50 prose-code:px-1 prose-code:rounded prose-table:text-sm">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {article.body}
              </ReactMarkdown>
            </article>

            {/* Share - bottom */}
            <div className="mt-10">
              <ShareArticle
                url={shareUrl}
                title={article.title}
                excerpt={shareExcerpt}
                slug={article.slug}
                category={article.category}
                variant="card"
              />
            </div>

            {/* Mid-content paid CTA */}
            {!article.is_sponsored && !topic && featuredEbook && (
              <aside className="my-12 bg-gradient-to-br from-emerald-50 to-teal-50 border border-emerald-100 rounded-3xl p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6">
                {featuredEbook.thumbnail && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={featuredEbook.thumbnail}
                    alt={featuredEbook.name}
                    className="w-32 h-40 object-cover rounded-xl border border-gray-100 shrink-0"
                  />
                )}
                <div className="flex-1 text-center sm:text-left">
                  <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 mb-2">
                    Featured guide
                  </p>
                  <h3 className="text-xl font-bold text-gray-900 mb-2">
                    {featuredEbook.name}
                  </h3>
                  <p className="text-sm text-gray-600 mb-4 line-clamp-2">
                    {featuredEbook.description}
                  </p>
                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    <TrackedLink
                      href={`/ebooks/buy/${featuredEbook.id}`}
                      event="blog_inline_ebook_cta_clicked"
                      eventProps={{
                        article_slug: article.slug,
                        article_category: article.category,
                        productId: featuredEbook.id,
                      }}
                      className="bg-emerald-700 text-white font-bold px-5 py-3 rounded-xl hover:bg-emerald-800 transition-colors text-sm w-full sm:w-auto text-center"
                    >
                      Buy now - KSh {featuredEbook.price.toLocaleString("en-KE")} →
                    </TrackedLink>
                    <TrackedLink
                      href="/auth/register?plan=premium"
                      event="blog_inline_premium_cta_clicked"
                      eventProps={{
                        article_slug: article.slug,
                        article_category: article.category,
                      }}
                      className="text-sm font-bold text-emerald-700 hover:underline"
                    >
                      Or get it free with Premium (KSh 500/mo) →
                    </TrackedLink>
                  </div>
                </div>
              </aside>
            )}

            {/* Sponsor closing CTA */}
            {article.is_sponsored && article.sponsor_url && (
              <div className="mt-12 bg-amber-50 border border-amber-200 rounded-3xl p-8 text-center">
                <p className="text-xs font-bold text-amber-700 uppercase tracking-wide mb-2">Sponsored by {article.sponsor_name}</p>
                <h2 className="text-xl font-bold text-gray-900 mb-3">{article.sponsor_cta ?? "Learn more from our sponsor"}</h2>
                <a
                  href={article.sponsor_url}
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  className="inline-block bg-amber-600 text-white font-bold px-6 py-3 rounded-xl hover:bg-amber-700 transition-colors text-sm"
                >
                  Visit {article.sponsor_name} →
                </a>
              </div>
            )}

            {/* Forex and crypto: one plain offer of the matching guide */}
            {topic && (
              <aside className="mt-12 bg-emerald-50 border border-emerald-100 rounded-3xl p-6 sm:p-8">
                <h2 className="text-xl font-bold text-gray-900 mb-2">Learn it properly before you risk money</h2>
                <p className="text-sm text-gray-600 mb-4">
                  Start with the <Link href={`/${topic.slug}`} className="text-emerald-700 font-semibold hover:underline">{topic.heading}</Link> overview. This article is education, not investment advice.
                </p>
                {featuredEbook && (
                  <TrackedLink
                    href={`/ebooks/buy/${featuredEbook.id}`}
                    event="blog_footer_ebook_cta_clicked"
                    eventProps={{ article_slug: article.slug, article_category: article.category, productId: featuredEbook.id }}
                    className="inline-block bg-emerald-700 text-white font-bold px-5 py-3 rounded-xl hover:bg-emerald-800 transition-colors text-sm"
                  >
                    Get the {topic.category.toLowerCase()} guide, KSh {featuredEbook.price.toLocaleString("en-KE")}
                  </TrackedLink>
                )}
              </aside>
            )}

            {article.category === TOPICS.stocks.category && (
              <p className="mt-10 text-sm text-gray-600">
                New to shares? Start with{" "}
                <Link href="/stocks" className="text-emerald-700 font-semibold hover:underline">how to buy shares in Kenya</Link>.
              </p>
            )}

            {/* End-of-article paid CTA */}
            {!topic && (
            <div className="mt-12 bg-gradient-to-br from-emerald-700 to-emerald-900 rounded-3xl p-8 sm:p-10 text-center text-white shadow-xl">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-200 mb-3">
                Stop reading. Start investing.
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold mb-3">
                {featuredEbook
                  ? "Get the playbook this article only scratched."
                  : "Get the framework Kenyan investors use to compound on the NSE."}
              </h2>
              <p className="text-emerald-100 mb-7 max-w-xl mx-auto">
                {featuredEbook
                  ? `${featuredEbook.name} - 13 chapters covering stock picking, dividend laddering, position sizing and exit strategy on the NSE.`
                  : "Subscribe from KSh 300/mo for weekly NSE research, deep-dive company analysis, and personalised stock picks."}
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                {featuredEbook ? (
                  <TrackedLink
                    href={`/ebooks/buy/${featuredEbook.id}`}
                    event="blog_footer_ebook_cta_clicked"
                    eventProps={{
                      article_slug: article.slug,
                      article_category: article.category,
                      productId: featuredEbook.id,
                    }}
                    className="inline-block bg-white text-emerald-800 font-bold px-7 py-3.5 rounded-xl hover:bg-emerald-50 transition-colors text-sm shadow-md"
                  >
                    Buy the Complete Guide - KSh {featuredEbook.price.toLocaleString("en-KE")} →
                  </TrackedLink>
                ) : (
                  <TrackedLink
                    href="/auth/register?plan=premium"
                    event="blog_footer_premium_cta_clicked"
                    eventProps={{
                      article_slug: article.slug,
                      article_category: article.category,
                    }}
                    className="inline-block bg-white text-emerald-800 font-bold px-7 py-3.5 rounded-xl hover:bg-emerald-50 transition-colors text-sm shadow-md"
                  >
                    Start Premium - KSh 500/mo →
                  </TrackedLink>
                )}
                <TrackedLink
                  href="/auth/register?plan=intermediary"
                  event="blog_footer_intermediary_cta_clicked"
                  eventProps={{
                    article_slug: article.slug,
                    article_category: article.category,
                  }}
                  className="inline-block border border-emerald-300/50 text-emerald-50 font-semibold px-7 py-3.5 rounded-xl hover:bg-emerald-800/40 transition-colors text-sm"
                >
                  Or subscribe from KSh 300/mo
                </TrackedLink>
              </div>
              <p className="mt-5 text-xs text-emerald-200">
                Prefer to try free first?{" "}
                <Link
                  href="/investor-profiler"
                  className="underline underline-offset-2 hover:text-white"
                >
                  Take the 3-minute investor quiz
                </Link>
                .
              </p>
            </div>

            )}

            {/* Back to blog */}
            <div className="mt-10 pt-8 border-t border-gray-100">
              <Link href={topic ? `/${topic.slug}` : "/blog"} className="text-sm text-emerald-700 hover:underline">
                ← Back to {topic ? topic.heading : "Blog"}
              </Link>
            </div>
          </div>

          {/* Related articles */}
          {relatedArticles.length > 0 && (
            <section className="border-t border-gray-100 bg-gray-50 py-12">
              <div className="max-w-6xl mx-auto px-4 sm:px-6">
                <h2 className="text-xl font-bold text-gray-900 mb-8">{topic ? `More on ${topic.category.toLowerCase()}` : "More from NSE Academy"}</h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {relatedArticles.map((a) => (
                    <article key={a.id} className="group bg-white rounded-2xl p-6 border border-gray-100 hover:border-emerald-200 transition-colors flex flex-col">
                      <Link href={`/blog/${a.slug}`} className="block">
                        <span className={`inline-block text-xs font-bold px-2.5 py-1 rounded-full mb-3 ${CATEGORY_COLORS[a.category] ?? "bg-gray-100 text-gray-600"}`}>
                          {a.category}
                        </span>
                        <h3 className="font-bold text-gray-900 leading-snug group-hover:text-emerald-700 transition-colors line-clamp-2 mb-2">
                          {a.title}
                        </h3>
                      </Link>
                      <div className="flex items-center justify-between gap-3 mt-3">
                        <p className="text-xs text-gray-400 min-w-0 truncate">
                          <time dateTime={a.publishedAt}>{formatDate(a.publishedAt)}</time>
                          {" · "}
                          {a.read_time_minutes} min
                        </p>
                        <ShareArticle
                          url={`${siteUrl}/blog/${a.slug}`}
                          title={a.title}
                          excerpt={a.excerpt ?? undefined}
                          slug={a.slug}
                          category={a.category}
                          variant="compact"
                        />
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}
        </main>

        <PublicFooter />
      </div>
    </>
  );
}
