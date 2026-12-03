import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/api_client.dart';
import '../../core/theme.dart';
import '../../data/models/watchlist.dart';
import '../../state/providers.dart';
import '../../widgets/member_widgets.dart';

/// Shown on Home until the member has confirmed their email, because the evening digest waits for it.
class VerifyEmailBanner extends ConsumerStatefulWidget {
  const VerifyEmailBanner({super.key});

  @override
  ConsumerState<VerifyEmailBanner> createState() => _VerifyEmailBannerState();
}

class _VerifyEmailBannerState extends ConsumerState<VerifyEmailBanner> {
  bool _busy = false;
  String? _note;

  Future<void> _resend() async {
    setState(() {
      _busy = true;
      _note = null;
    });
    try {
      final already = await ref.read(memberRepositoryProvider).resendConfirmation();
      if (already) {
        ref.invalidate(accountProvider);
      } else {
        _note = 'Sent. Check your inbox, and your spam folder.';
      }
    } on ApiException catch (e) {
      _note = e.statusCode == 429 ? 'Please wait a minute before asking again.' : e.message;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final signedIn = ref.watch(authProvider.select((a) => a.value?.signedIn ?? false));
    if (!signedIn) return const SizedBox.shrink();
    // Only a clear "not confirmed" shows the banner; while loading, or when the server did not say, show nothing.
    final unconfirmed = ref.watch(accountProvider).value?.emailVerified == false;
    if (!unconfirmed) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(bottom: Gap.section),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: c.warning.withValues(alpha: 0.10), borderRadius: BorderRadius.circular(Gap.radiusCard), border: Border.all(color: c.warning.withValues(alpha: 0.4))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(Icons.mark_email_unread_rounded, color: c.warning, size: 22),
            const SizedBox(width: 10),
            Expanded(child: Text.rich(TextSpan(style: AppText.bodySmall(c.textPrimary), children: const [TextSpan(text: 'Confirm your email. ', style: TextStyle(fontWeight: FontWeight.w700)), TextSpan(text: 'We sent you a link. Your evening market digest starts once you press it.')]))),
          ]),
          const SizedBox(height: 10),
          Row(children: [
            OutlinedButton(style: OutlinedButton.styleFrom(minimumSize: const Size(0, 38)), onPressed: _busy ? null : _resend, child: Text(_busy ? 'Sending…' : 'Send it again')),
            if (_note != null) ...[const SizedBox(width: 12), Expanded(child: Text(_note!, style: AppText.caption(c.textPrimary).copyWith(fontWeight: FontWeight.w600)))],
          ]),
        ]),
      ),
    );
  }
}

/// For a member who follows nothing yet: pick a few and the evening digest becomes theirs.
class WatchlistPrompt extends ConsumerStatefulWidget {
  const WatchlistPrompt({super.key});

  @override
  ConsumerState<WatchlistPrompt> createState() => _WatchlistPromptState();
}

class _WatchlistPromptState extends ConsumerState<WatchlistPrompt> {
  Set<String>? _picked;
  bool _saving = false;

  Future<void> _save(Set<String> picked) async {
    setState(() => _saving = true);
    final ok = await runAction(context, () async {
      await ref.read(memberRepositoryProvider).followMany(picked.toList());
    }, done: 'Done. These are in tonight\'s digest.');
    if (ok) ref.invalidate(watchlistProvider);
    if (mounted) setState(() => _saving = false);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final signedIn = ref.watch(authProvider.select((a) => a.value?.signedIn ?? false));
    if (!signedIn) return const SizedBox.shrink();
    final list = ref.watch(watchlistProvider).value;
    final options = (ref.watch(watchSuggestionsProvider).value ?? const <WatchSuggestion>[]).take(8).toList();
    if (list == null || list.isNotEmpty || options.isEmpty) return const SizedBox.shrink();
    final picked = _picked ??= {for (final o in options.take(3)) o.ticker};
    return Padding(
      padding: const EdgeInsets.only(bottom: Gap.section),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: c.primarySurface, borderRadius: BorderRadius.circular(Gap.radiusCard), border: Border.all(color: c.primary.withValues(alpha: 0.25))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Which stocks do you follow?', style: AppText.h3(c.textPrimary)),
          const SizedBox(height: 4),
          Text('Pick a few. Their closing price and move go into your evening email, so it is about your stocks and not just the market.', style: AppText.bodySmall(c.textSecondary)),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final o in options)
              FilterChip(
                label: Text('${picked.contains(o.ticker) ? '✓ ' : '+ '}${o.ticker}'),
                selected: picked.contains(o.ticker),
                tooltip: o.name,
                showCheckmark: false,
                onSelected: (on) => setState(() => on ? picked.add(o.ticker) : picked.remove(o.ticker)),
              ),
          ]),
          const SizedBox(height: 12),
          // A Wrap, so the two buttons stack on a narrow screen or at a large text size instead of overflowing.
          Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            FilledButton(style: FilledButton.styleFrom(minimumSize: const Size(0, 44)), onPressed: picked.isEmpty || _saving ? null : () => _save(picked), child: Text(_saving ? 'Saving…' : 'Follow ${picked.length} ${picked.length == 1 ? 'stock' : 'stocks'}')),
            TextButton(onPressed: () => context.push('/tools/watchlist'), child: const Text('Search for others')),
          ]),
        ]),
      ),
    );
  }
}
