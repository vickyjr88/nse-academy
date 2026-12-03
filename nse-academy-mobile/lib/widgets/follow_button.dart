import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/theme.dart';
import '../state/providers.dart';
import 'member_widgets.dart';

/// Follows or unfollows a stock for the signed-in member; a signed-out member is sent to sign in. The followed stocks are
/// what the evening digest is about.
Future<void> toggleFollow(BuildContext context, WidgetRef ref, String ticker, {required bool following}) async {
  final repo = ref.read(memberRepositoryProvider);
  final ok = await runAction(context, () async {
    following ? await repo.unfollow(ticker) : await repo.follow(ticker);
  }, done: following ? 'You no longer follow $ticker.' : 'Following $ticker. It will be in your evening digest.');
  if (ok) ref.invalidate(watchlistProvider);
}

bool _signedIn(WidgetRef ref) => ref.watch(authProvider).value?.signedIn ?? false;
bool _isFollowing(WidgetRef ref, String ticker) => ref.watch(watchlistProvider).value?.any((w) => w.ticker == ticker) ?? false;

/// A star in an app bar.
class FollowIconButton extends ConsumerWidget {
  const FollowIconButton({super.key, required this.ticker});
  final String ticker;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final signedIn = _signedIn(ref);
    final following = signedIn && _isFollowing(ref, ticker);
    return IconButton(
      tooltip: following ? 'Stop following $ticker' : 'Follow $ticker',
      icon: Icon(following ? Icons.star_rounded : Icons.star_border_rounded, color: following ? context.c.primary : null),
      onPressed: () {
        HapticFeedback.mediumImpact();
        signedIn ? toggleFollow(context, ref, ticker, following: following) : context.push('/signin');
      },
    );
  }
}

/// A small pill in a list row.
class FollowChip extends ConsumerWidget {
  const FollowChip({super.key, required this.ticker});
  final String ticker;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final signedIn = _signedIn(ref);
    final following = signedIn && _isFollowing(ref, ticker);
    return OutlinedButton(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(0, 32),
        padding: const EdgeInsets.symmetric(horizontal: 12),
        foregroundColor: following ? Colors.white : c.primary,
        backgroundColor: following ? c.primary : null,
        side: BorderSide(color: c.primary),
        textStyle: AppText.caption(c.primary).copyWith(fontWeight: FontWeight.w700),
      ),
      onPressed: () => signedIn ? toggleFollow(context, ref, ticker, following: following) : context.push('/signin'),
      child: Text(following ? 'Following' : 'Follow'),
    );
  }
}
