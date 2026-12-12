import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/config.dart';
import '../../core/theme.dart';
import '../../data/models/store.dart';
import '../../state/providers.dart';
import '../../widgets/cards.dart';
import '../../widgets/common.dart';
import '../../widgets/course_card.dart';
import '../home/home_screen.dart' show quickBookmark;
import '../store/store_widgets.dart';

const _names = {'stocks': 'Stocks', 'forex': 'Forex', 'crypto': 'Crypto'};

/// The website's tool pages that have a screen of their own here. Anything else opens on the website.
const _toolRoutes = {
  '/dividends': '/tools/dividends',
  '/brokers-compare': '/tools/brokers',
  '/calculators': '/tools/calculators',
  '/investor-profiler': '/tools/profiler',
  '/dashboard/stocks': '/tools/picks',
};

/// The Stocks, Forex and Crypto hubs: the question people arrive with and its answer, checked facts with their sources,
/// the courses and guide, the articles and the common questions.
class HubScreen extends ConsumerWidget {
  const HubScreen({super.key, required this.slug});
  final String slug;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final topics = ref.watch(topicsProvider);
    final topic = topics.value?.value[slug] ?? Topic.fallback(slug);
    final loaded = topics.value?.value[slug] != null;
    final books = ref.watch(booksProvider).value?.value ?? const <StoreBook>[];
    final guide = topic.guideIn(books);
    final allCourses = ref.watch(coursesProvider).value?.value ?? const [];
    // The NSE courses come with the plans; the forex and crypto courses are the add-ons sold with their guide.
    final courses = slug == 'stocks' ? allCourses.where((x) => !x.isAddon).toList() : allCourses.where((x) => x.isAddon && x.documentId == guide?.courseDocumentId).toList();
    final articles = ref.watch(articlesProvider((category: topic.category, search: null, page: 1)));
    final progress = ref.watch(progressProvider);

    void open(String url) => launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);

    return Scaffold(
      appBar: AppBar(title: Text(_names[slug] ?? 'Markets', style: AppText.h3(c.textPrimary))),
      body: RefreshIndicator(
        onRefresh: () => refreshAll(ref),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(Gap.screen, 4, Gap.screen, 32),
          children: [
            Text(topic.heading, style: AppText.h1(c.textPrimary).copyWith(fontSize: 24)),
            if (slug == 'stocks') ...[
              const SizedBox(height: 14),
              FilledButton.icon(style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(46)), onPressed: () => context.go('/stocks'), icon: const Icon(Icons.show_chart_rounded), label: const Text('See share prices')),
            ],
            if (topic.question.isNotEmpty) ...[
              const SizedBox(height: 16),
              Text(topic.question, style: AppText.h3(c.textPrimary)),
              const SizedBox(height: 6),
              Text(topic.answer, style: AppText.body(c.textSecondary)),
            ],
            if (!loaded && !topics.isLoading) ...[
              const SizedBox(height: 12),
              CalloutBlock(kind: CalloutKind.keyPoint, child: Text('The key facts could not be loaded. Pull down to try again.', style: AppText.bodySmall(c.textPrimary))),
            ],
            if (topic.facts.isNotEmpty) ...[
              const SizedBox(height: 18),
              SurfaceCard(
                color: c.primarySurface,
                borderColor: c.primary.withValues(alpha: 0.25),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(topic.checkedOn.isEmpty ? 'Key facts' : 'Key facts, checked ${topic.checkedOn}', style: AppText.h3(c.textPrimary).copyWith(fontSize: 16)),
                  for (final f in topic.facts) ...[
                    const SizedBox(height: 12),
                    Text(f.text, style: AppText.bodySmall(c.textPrimary)),
                    if (f.sourceUrl.isNotEmpty)
                      InkWell(
                        onTap: () => open(f.sourceUrl),
                        child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text('Source: ${f.sourceLabel}', style: AppText.caption(c.primary).copyWith(decoration: TextDecoration.underline, decorationColor: c.primary))),
                      ),
                  ],
                ]),
              ),
            ],
            if (courses.isNotEmpty) ...[
              const SizedBox(height: Gap.section),
              SectionHeader(courses.length == 1 ? 'The course' : 'Courses'),
              for (final course in courses) Padding(padding: const EdgeInsets.only(bottom: Gap.cardGap), child: CourseCard(course: course)),
            ],
            if (guide != null) ...[
              const SizedBox(height: Gap.section - 8),
              SectionHeader(guide.isCourse ? 'Get the course and ebook' : 'The full guide', action: 'All ebooks', onAction: () => context.push('/store')),
              BookCard(book: guide),
            ],
            const SizedBox(height: Gap.section),
            SectionHeader(topic.guidesHeading, action: 'See all', onAction: () => context.push('/category/${Uri.encodeComponent(topic.category)}')),
            articles.when(
              loading: () => const Skeleton(height: 96),
              error: (e, _) => ErrorState(error: e, onRetry: () => ref.invalidate(articlesProvider)),
              data: (d) => Column(children: [
                if (d.value.articles.isEmpty) Text('The first articles are on their way.', style: AppText.bodySmall(c.textSecondary)),
                for (final a in d.value.articles.take(6))
                  Padding(
                    padding: const EdgeInsets.only(bottom: Gap.cardGap),
                    child: ArticleCard(article: a, bookmarked: progress.isBookmarked(a.slug), progress: progress.articleProgress[a.slug], onTap: () => context.push('/article/${a.slug}'), onLongPress: () => quickBookmark(context, ref, a)),
                  ),
              ]),
            ),
            if (topic.tools.isNotEmpty) ...[
              const SizedBox(height: Gap.section - 8),
              const SectionHeader('Tools'),
              for (final t in topic.tools)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  title: Text(t.title, style: AppText.body(c.textPrimary).copyWith(fontWeight: FontWeight.w600)),
                  subtitle: Text(t.text, style: AppText.caption(c.textSecondary)),
                  trailing: Icon(t.href == '/companies' || _toolRoutes.containsKey(t.href) ? Icons.chevron_right_rounded : Icons.open_in_new_rounded, color: c.textMuted, size: 20),
                  onTap: () {
                    if (t.href == '/companies') {
                      context.go('/stocks');
                    } else if (_toolRoutes[t.href] case final route?) {
                      context.push(route);
                    } else {
                      open('${AppConfig.siteBase}${t.href}');
                    }
                  },
                ),
            ],
            if (topic.faqs.isNotEmpty) ...[
              const SizedBox(height: Gap.section - 8),
              const SectionHeader('Common questions'),
              for (final f in topic.faqs)
                Theme(
                  data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
                  child: ExpansionTile(
                    tilePadding: EdgeInsets.zero,
                    childrenPadding: const EdgeInsets.only(bottom: 12),
                    expandedCrossAxisAlignment: CrossAxisAlignment.start,
                    title: Text(f.q, style: AppText.bodySmall(c.textPrimary).copyWith(fontWeight: FontWeight.w600)),
                    children: [Text(f.a, style: AppText.bodySmall(c.textSecondary))],
                  ),
                ),
            ],
            const SizedBox(height: 16),
            Text('Education only, not investment advice. We do not recommend any broker, platform, share or coin.', style: AppText.caption(c.textMuted)),
          ],
        ),
      ),
    );
  }
}
