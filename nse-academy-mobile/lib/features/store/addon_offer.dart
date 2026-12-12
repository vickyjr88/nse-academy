import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/theme.dart';
import '../../state/providers.dart';
import '../../widgets/common.dart';
import '../billing/billing_controller.dart';

/// Shown in an add-on course the member does not hold: what it takes to get it, leading to the ebook's own page.
class AddonOffer extends ConsumerWidget {
  const AddonOffer({super.key, required this.courseDocumentId, this.lesson = false});
  final String courseDocumentId;

  /// Under a lesson preview, rather than at the top of the course.
  final bool lesson;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final signedIn = ref.watch(authProvider).value?.signedIn ?? false;
    final book = ref.watch(booksProvider).value?.value.where((b) => b.courseDocumentId == courseDocumentId).firstOrNull;
    final price = book?.playProductId == null ? null : ref.watch(bookOffersProvider).value?[book!.playProductId]?.price;
    return SurfaceCard(
      color: c.primarySurface,
      borderColor: c.primary.withValues(alpha: 0.3),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(lesson ? 'The rest of this lesson comes with the course' : 'Course and ebook together', style: AppText.h3(c.textPrimary).copyWith(fontSize: 16)),
        const SizedBox(height: 6),
        Text('One payment opens every lesson and the ebook. Until then you can read each lesson\'s preview.', style: AppText.bodySmall(c.textSecondary)),
        const SizedBox(height: 14),
        if (book != null) FilledButton(style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(44)), onPressed: () => context.push('/store/${book.id}'), child: Text(price == null ? 'View the course and ebook' : 'Get it for $price')),
        if (!signedIn) TextButton(onPressed: () => context.push('/signin'), child: const Text('Already own it? Sign in')),
      ]),
    );
  }
}
