import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../state/providers.dart';
import '../../widgets/common.dart';
import '../billing/billing_controller.dart';
import '../billing/billing_gateway.dart';
import 'store_widgets.dart';

/// Everything the member can read: bought in the app or on the website, or included in their plan.
class LibraryScreen extends ConsumerWidget {
  const LibraryScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final signedIn = ref.watch(authProvider).value?.signedIn ?? false;
    final shelf = ref.watch(shelfProvider);
    final courses = ref.watch(coursesProvider).value?.value ?? const [];
    Widget message(String text, String button, VoidCallback onPressed) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 48),
          child: Column(children: [
            Icon(Icons.local_library_rounded, size: 44, color: c.textMuted),
            const SizedBox(height: 12),
            Text(text, style: AppText.body(c.textSecondary), textAlign: TextAlign.center),
            const SizedBox(height: 16),
            FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(160, 44)), onPressed: onPressed, child: Text(button)),
          ]),
        );
    return Scaffold(
      appBar: AppBar(title: Text('My library', style: AppText.h3(c.textPrimary))),
      body: RefreshIndicator(
        onRefresh: () => refreshAll(ref),
        child: ListView(
          padding: const EdgeInsets.fromLTRB(Gap.screen, 4, Gap.screen, 32),
          children: [
            if (!signedIn)
              message('Sign in with your NSE Academy account to see your ebooks and courses.', 'Sign in', () => context.push('/signin'))
            else
              ...shelf.when(
                skipLoadingOnReload: true,
                loading: () => const [Skeleton(height: 110), SizedBox(height: 12), Skeleton(height: 110)],
                error: (e, _) => [ErrorState(error: e, onRetry: () => ref.invalidate(shelfProvider))],
                data: (s) => [
                  if (s.books.isEmpty) message('Nothing here yet. Ebooks and courses you own appear here.', 'Browse the store', () => context.push('/store')),
                  for (final book in s.books)
                    Padding(
                      padding: const EdgeInsets.only(bottom: Gap.cardGap),
                      child: SurfaceCard(
                        padding: const EdgeInsets.all(12),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            BookCover(book.coverUrl, width: 96),
                            const SizedBox(width: 12),
                            Expanded(child: Text(book.title, style: AppText.body(c.textPrimary).copyWith(fontWeight: FontWeight.w600), maxLines: 3, overflow: TextOverflow.ellipsis)),
                          ]),
                          const SizedBox(height: 10),
                          Wrap(spacing: 8, runSpacing: 8, children: [
                            FilledButton.tonalIcon(onPressed: () => downloadBook(context, ref, book.id), icon: const Icon(Icons.download_rounded, size: 18), label: const Text('Download')),
                            for (final course in courses.where((x) => x.documentId == book.courseDocumentId))
                              OutlinedButton.icon(onPressed: () => context.push('/course/${course.id}'), icon: const Icon(Icons.school_rounded, size: 18), label: const Text('Open course')),
                          ]),
                        ]),
                      ),
                    ),
                ],
              ),
            if (signedIn && PlayBillingGateway.supported)
              TextButton.icon(onPressed: () => ref.read(billingProvider.notifier).restore(), icon: const Icon(Icons.restore_rounded, size: 16), label: const Text('Restore purchases')),
          ],
        ),
      ),
    );
  }
}
