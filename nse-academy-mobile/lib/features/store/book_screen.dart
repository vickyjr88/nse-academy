import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/config.dart';
import '../../core/theme.dart';
import '../../data/models/course.dart';
import '../../data/models/store.dart';
import '../../state/providers.dart';
import '../../widgets/common.dart';
import '../../widgets/member_widgets.dart';
import '../billing/billing_controller.dart';
import '../billing/billing_gateway.dart';
import 'store_widgets.dart';

/// One ebook or add-on: what it is, and buying, downloading or opening it.
class BookScreen extends ConsumerWidget {
  const BookScreen({super.key, required this.bookId});
  final String bookId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    ref.listen(billingProvider.select((b) => b.message), (_, m) {
      if (m != null && m.isNotEmpty) {
        showMessage(context, m);
        ref.read(billingProvider.notifier).clearMessage();
      }
    });
    final books = ref.watch(booksProvider);
    return Scaffold(
      appBar: AppBar(),
      body: books.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => ErrorState(error: e, onRetry: () => ref.invalidate(booksProvider)),
        data: (d) {
          final book = d.value.where((b) => b.id == bookId).firstOrNull;
          if (book == null) return Center(child: Padding(padding: const EdgeInsets.all(Gap.screen), child: Text('This is no longer on sale. Anything you own is in My library.', style: AppText.body(c.textSecondary), textAlign: TextAlign.center)));
          final course = book.isCourse ? ref.watch(coursesProvider).value?.value.where((x) => x.documentId == book.courseDocumentId).firstOrNull : null;
          return ListView(
            padding: const EdgeInsets.fromLTRB(Gap.screen, 4, Gap.screen, 32),
            children: [
              BookCover(book.coverUrl, width: double.infinity, radius: Gap.radiusCard),
              const SizedBox(height: 16),
              Text(book.title, style: AppText.h1(c.textPrimary).copyWith(fontSize: 24)),
              const SizedBox(height: 14),
              _Actions(book: book, course: course),
              const SizedBox(height: 20),
              if (book.description.isNotEmpty) Text(book.description, style: AppText.body(c.textSecondary)),
              const SizedBox(height: 20),
              Text('What you get', style: AppText.h3(c.textPrimary)),
              const SizedBox(height: 8),
              if (book.isCourse) _Got(Icons.school_rounded, course == null ? 'The full course, in this app' : 'The course in this app: ${course.modules.length} chapters, ${course.lessonCount} lessons'),
              const _Got(Icons.picture_as_pdf_rounded, 'The ebook to download and keep'),
              if (course != null) ...[
                const SizedBox(height: 12),
                OutlinedButton.icon(onPressed: () => context.push('/course/${course.id}'), icon: const Icon(Icons.list_alt_rounded), label: const Text('See the course contents')),
              ],
              const SizedBox(height: 16),
              Text('Educational content only, not investment advice.', style: AppText.caption(c.textMuted)),
            ],
          );
        },
      ),
    );
  }
}

class _Got extends StatelessWidget {
  const _Got(this.icon, this.text);
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Icon(icon, size: 20, color: c.primary), const SizedBox(width: 10), Expanded(child: Text(text, style: AppText.bodySmall(c.textPrimary)))]),
    );
  }
}

class _Actions extends ConsumerWidget {
  const _Actions({required this.book, this.course});
  final StoreBook book;
  final Course? course;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    const size = Size.fromHeight(48);
    final signedIn = ref.watch(authProvider).value?.signedIn ?? false;
    final shelf = ref.watch(shelfProvider);
    final owned = shelf.value?.owns(book.id) ?? false;

    if (owned) {
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (course != null) ...[
          FilledButton.icon(style: FilledButton.styleFrom(minimumSize: size), onPressed: () => context.push('/course/${course!.id}'), icon: const Icon(Icons.school_rounded), label: const Text('Open the course')),
          const SizedBox(height: 10),
          OutlinedButton.icon(style: OutlinedButton.styleFrom(minimumSize: size), onPressed: () => downloadBook(context, ref, book.id), icon: const Icon(Icons.download_rounded), label: const Text('Download the ebook')),
        ] else
          FilledButton.icon(style: FilledButton.styleFrom(minimumSize: size), onPressed: () => downloadBook(context, ref, book.id), icon: const Icon(Icons.download_rounded), label: const Text('Download the ebook')),
      ]);
    }
    // Do not offer to sell to someone who may already own it.
    if (signedIn && shelf.isLoading && !shelf.hasValue) return const Center(child: Padding(padding: EdgeInsets.all(8), child: CircularProgressIndicator()));

    final busy = ref.watch(billingProvider.select((b) => b.busy));
    final offers = ref.watch(bookOffersProvider);
    final offer = book.playProductId == null ? null : offers.value?[book.playProductId];
    final plans = [for (final t in book.includedIn) t.label];

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (!signedIn) ...[
        FilledButton(style: FilledButton.styleFrom(minimumSize: size), onPressed: () => context.push('/signin'), child: Text(offer == null ? 'Sign in' : 'Sign in to buy · ${offer.price}')),
        const SizedBox(height: 6),
        Text('Your library is kept on your NSE Academy account. If you already own this, it appears there.', style: AppText.caption(c.textSecondary), textAlign: TextAlign.center),
      ] else if (offer != null) ...[
        FilledButton(style: FilledButton.styleFrom(minimumSize: size), onPressed: busy ? null : () => ref.read(billingProvider.notifier).buyBook(offer), child: Text(busy ? 'Please wait…' : 'Buy for ${offer.price}')),
        const SizedBox(height: 6),
        Text('One payment through Google Play. Yours to keep, on your NSE Academy account.', style: AppText.caption(c.textSecondary), textAlign: TextAlign.center),
        TextButton(onPressed: busy ? null : () => ref.read(billingProvider.notifier).restore(), child: const Text('Restore purchases')),
      ] else if (offers.isLoading) ...[
        const Center(child: Padding(padding: EdgeInsets.all(8), child: CircularProgressIndicator())),
      ] else ...[
        CalloutBlock(kind: CalloutKind.keyPoint, child: Text('This is not on sale in the app. If you already own it, it is in My library.', style: AppText.bodySmall(c.textPrimary))),
        if (AppConfig.webUpgradeLinks) ...[
          const SizedBox(height: 10),
          FilledButton(style: FilledButton.styleFrom(minimumSize: size), onPressed: () => launchUrl(Uri.parse('${AppConfig.siteBase}/ebooks/buy/${book.id}'), mode: LaunchMode.externalApplication), child: const Text('Buy on the website')),
        ],
      ],
      if (plans.isNotEmpty) ...[
        const SizedBox(height: 10),
        Text('Included at no extra cost with the ${plans.join(' and ')} plan${plans.length == 1 ? '' : 's'}.', style: AppText.bodySmall(c.textSecondary), textAlign: TextAlign.center),
        if (PlayBillingGateway.supported && signedIn) TextButton(onPressed: () => context.push('/profile/plan'), child: const Text('See plans')),
      ],
    ]);
  }
}
