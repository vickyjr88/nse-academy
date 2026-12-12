import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../state/providers.dart';
import '../../widgets/common.dart';
import 'store_widgets.dart';

/// The ebook store: the add-on courses (with their ebooks) first, then the books on their own.
class StoreScreen extends ConsumerWidget {
  const StoreScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final books = ref.watch(booksProvider);
    return Scaffold(
      appBar: AppBar(
        title: Text('Ebooks and courses', style: AppText.h3(c.textPrimary)),
        actions: [TextButton(onPressed: () => context.push('/library'), child: const Text('My library'))],
      ),
      body: RefreshIndicator(
        onRefresh: () => refreshAll(ref),
        child: books.when(
          loading: () => ListView(padding: const EdgeInsets.all(Gap.screen), children: const [Skeleton(height: 260), SizedBox(height: 12), Skeleton(height: 260)]),
          error: (e, _) => ErrorState(error: e, onRetry: () => ref.invalidate(booksProvider)),
          data: (d) {
            final courses = d.value.where((b) => b.isCourse).toList();
            final ebooks = d.value.where((b) => !b.isCourse).toList();
            return ListView(
              padding: const EdgeInsets.fromLTRB(Gap.screen, 4, Gap.screen, 32),
              children: [
                if (d.fromCache) CachedBanner(fetchedAt: d.fetchedAt),
                if (d.value.isEmpty) Padding(padding: const EdgeInsets.only(top: 40), child: Center(child: Text('Nothing is on sale at the moment.', style: AppText.body(c.textSecondary)))),
                if (courses.isNotEmpty) ...[
                  const SectionHeader('Courses with their ebook'),
                  for (final b in courses) Padding(padding: const EdgeInsets.only(bottom: Gap.cardGap), child: BookCard(book: b)),
                  const SizedBox(height: 12),
                ],
                if (ebooks.isNotEmpty) ...[
                  const SectionHeader('Ebooks'),
                  for (final b in ebooks) Padding(padding: const EdgeInsets.only(bottom: Gap.cardGap), child: BookCard(book: b)),
                ],
                const SizedBox(height: 8),
                Text('Educational content only, not investment advice.', style: AppText.caption(c.textMuted)),
              ],
            );
          },
        ),
      ),
    );
  }
}
