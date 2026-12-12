import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api_client.dart';
import '../../core/theme.dart';
import '../../data/models/store.dart';
import '../../state/providers.dart';
import '../../widgets/common.dart';
import '../../widgets/member_widgets.dart';
import '../billing/billing_controller.dart';

/// Covers are 1200 x 800. A missing or broken one becomes a plain book tile.
class BookCover extends StatelessWidget {
  const BookCover(this.url, {super.key, this.width, this.radius = 10});
  final String? url;
  final double? width;
  final double radius;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final placeholder = Container(color: c.primarySurface, child: Center(child: Icon(Icons.menu_book_rounded, color: c.primary, size: 28)));
    return ClipRRect(
      borderRadius: BorderRadius.circular(radius),
      child: SizedBox(
        width: width,
        child: AspectRatio(aspectRatio: 3 / 2, child: url == null ? placeholder : Image.network(url!, fit: BoxFit.cover, errorBuilder: (_, _, _) => placeholder)),
      ),
    );
  }
}

/// A book in a list: cover, what it is, and where the member stands with it.
class BookCard extends ConsumerWidget {
  const BookCard({super.key, required this.book});
  final StoreBook book;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final owned = ref.watch(shelfProvider).value?.owns(book.id) ?? false;
    // Play's own price, in the member's currency; nothing where the app cannot sell it.
    final price = book.playProductId == null ? null : ref.watch(bookOffersProvider).value?[book.playProductId]?.price;
    return Tappable(
      onTap: () => context.push('/store/${book.id}'),
      child: SurfaceCard(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          BookCover(book.coverUrl, width: double.infinity),
          const SizedBox(height: 10),
          Text(book.isCourse ? 'COURSE + EBOOK' : 'EBOOK', style: AppText.caption(c.primary).copyWith(fontWeight: FontWeight.w700, fontSize: 10, letterSpacing: 0.8)),
          const SizedBox(height: 4),
          Text(book.title, style: AppText.h3(c.textPrimary).copyWith(fontSize: 16), maxLines: 3, overflow: TextOverflow.ellipsis),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(
              child: owned
                  ? Text('In your library', style: AppText.bodySmall(c.gain).copyWith(fontWeight: FontWeight.w700))
                  : (price != null ? Text(price, style: AppText.body(c.textPrimary).copyWith(fontWeight: FontWeight.w700)) : const ArrowLink('View details')),
            ),
            if (owned) Icon(Icons.check_circle_rounded, size: 18, color: c.gain),
          ]),
        ]),
      ),
    );
  }
}

/// Gets a short-lived link from the server and hands it to the phone's browser, which saves the file.
Future<void> downloadBook(BuildContext context, WidgetRef ref, String bookId) async {
  try {
    final link = await ref.read(storeRepositoryProvider).downloadLink(bookId);
    final opened = await launchUrl(link, mode: LaunchMode.externalApplication);
    if (!opened && context.mounted) showMessage(context, 'No app on this phone could open the download.');
  } on ApiException catch (e) {
    if (context.mounted) showMessage(context, e.message);
  } catch (_) {
    if (context.mounted) showMessage(context, 'The download could not start. Please try again.');
  }
}
