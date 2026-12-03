import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/format.dart';
import '../../core/theme.dart';
import '../../data/models/corporate_action.dart';
import '../../state/providers.dart';
import '../../widgets/common.dart';
import '../../widgets/follow_button.dart';

/// "today", "tomorrow" or "in 5 days"; null once the register has closed. Pure so it can be tested.
String? registerCountdown(int? days) => days == null ? null : (days == 0 ? 'today' : (days == 1 ? 'tomorrow' : 'in $days days'));

const _faqs = [
  ('What does the register closing date mean?', 'A company pays its dividend to the shareholders on its register on a set day. To qualify, you need to own the shares by then.'),
  ('How early must I buy?', 'Trades on the NSE settle in three trading days, so shares bought a day or two before the register closes may not be on it in time. Buy earlier, and check the company\'s own announcement for the exact last day.'),
  ('When is it paid?', 'On the payment date in the announcement, usually a few weeks after the register closes.'),
];

/// Which companies are paying, how much per share, the day the register closes and the day the money is paid.
class DividendsScreen extends ConsumerWidget {
  const DividendsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final async = ref.watch(dividendCalendarProvider);
    return Scaffold(
      appBar: AppBar(title: Text('Dividend calendar', style: AppText.h3(c.textPrimary))),
      body: async.when(
        loading: () => ListView(padding: const EdgeInsets.all(Gap.screen), children: [for (var i = 0; i < 4; i++) const Padding(padding: EdgeInsets.only(bottom: 12), child: Skeleton(height: 120))]),
        error: (e, _) => ErrorState(error: e, onRetry: () => ref.invalidate(dividendCalendarProvider)),
        data: (d) {
          final cal = d.value;
          return RefreshIndicator(
            onRefresh: () async {
              ref.invalidate(dividendCalendarProvider);
              await ref.read(dividendCalendarProvider.future);
            },
            child: ListView(padding: const EdgeInsets.fromLTRB(Gap.screen, 4, Gap.screen, 32), children: [
              if (d.fromCache) CachedBanner(fetchedAt: d.fetchedAt),
              Text('Which companies are paying, how much per share, the day the register closes and the day it is paid. Follow a stock to have it in your evening digest.', style: AppText.bodySmall(c.textSecondary)),
              const SizedBox(height: Gap.section),
              Text('Coming up', style: AppText.h3(c.textPrimary)),
              const SizedBox(height: 10),
              if (cal.upcoming.isEmpty)
                const SurfaceCard(child: Text('No dividends are announced right now. This list updates when a company announces one.'))
              else
                for (final a in cal.upcoming) ActionCard(action: a, today: cal.today, follow: true),
              if (cal.recent.isNotEmpty) ...[
                const SizedBox(height: Gap.section),
                Text('Recently paid or closed', style: AppText.h3(c.textPrimary)),
                const SizedBox(height: 10),
                for (final a in cal.recent) ActionCard(action: a),
              ],
              const SizedBox(height: Gap.section),
              Text('How dividend dates work', style: AppText.h3(c.textPrimary)),
              const SizedBox(height: 10),
              for (final f in _faqs)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(f.$1, style: AppText.body(c.textPrimary).copyWith(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 2),
                    Text(f.$2, style: AppText.bodySmall(c.textSecondary).copyWith(height: 1.5)),
                  ]),
                ),
              const SizedBox(height: 4),
              Text('Educational content, not investment advice. Dates and amounts come from company announcements and can change, so check the announcement itself before you act.', style: AppText.caption(c.textMuted)),
            ]),
          );
        },
      ),
    );
  }
}

/// One announcement. [today] adds the countdown to the register closing; [follow] adds a follow button; [showTicker] is
/// off on a company's own page.
class ActionCard extends StatelessWidget {
  const ActionCard({super.key, required this.action, this.today, this.follow = false, this.showTicker = true});
  final CorporateAction action;
  final DateTime? today;
  final bool follow;
  final bool showTicker;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final a = action;
    final left = today == null ? null : registerCountdown(a.daysToRegisterClose(today!));
    final soon = today != null && (a.daysToRegisterClose(today!) ?? 99) <= 7;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: SurfaceCard(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            if (showTicker) ...[
              GestureDetector(onTap: () => context.push('/stock/${a.ticker}'), child: Text(a.ticker, style: AppText.body(c.primary).copyWith(fontWeight: FontWeight.w800))),
              const SizedBox(width: 8),
            ],
            Container(padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2), decoration: BoxDecoration(color: c.surfaceElevated, borderRadius: BorderRadius.circular(Gap.radiusPill), border: Border.all(color: c.border)), child: Text(a.kindLabel, style: AppText.caption(c.textSecondary).copyWith(fontWeight: FontWeight.w600, fontSize: 11))),
            const Spacer(),
            if (follow) FollowChip(ticker: a.ticker),
          ]),
          const SizedBox(height: 8),
          Text(a.headline, style: AppText.bodySmall(c.textPrimary).copyWith(height: 1.4)),
          const SizedBox(height: 10),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            _Fact('Per share', a.amount == null ? '-' : 'KSh ${formatPrice(a.amount!)}'),
            _Fact('Register closes', formatDay(a.booksCloseOn), chip: left, chipWarn: soon),
            _Fact('Paid', formatDay(a.paymentOn)),
          ]),
          if (a.sourceUrl != null && a.sourceUrl!.isNotEmpty)
            TextButton(
              style: TextButton.styleFrom(padding: EdgeInsets.zero, minimumSize: const Size(0, 30), alignment: Alignment.centerLeft),
              onPressed: () => launchUrl(Uri.parse(a.sourceUrl!), mode: LaunchMode.externalApplication),
              child: const ArrowLink('Read the announcement'),
            ),
        ]),
      ),
    );
  }
}

class _Fact extends StatelessWidget {
  const _Fact(this.label, this.value, {this.chip, this.chipWarn = false});
  final String label;
  final String value;
  final String? chip;
  final bool chipWarn;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Expanded(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, style: AppText.caption(c.textMuted)),
        const SizedBox(height: 2),
        Text(value, style: AppText.bodySmall(c.textPrimary).copyWith(fontWeight: FontWeight.w600)),
        if (chip != null) ...[
          const SizedBox(height: 4),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
            decoration: BoxDecoration(color: (chipWarn ? c.warning : c.gain).withValues(alpha: 0.14), borderRadius: BorderRadius.circular(Gap.radiusPill)),
            child: Text(chip!, style: AppText.caption(chipWarn ? c.warning : c.gain).copyWith(fontWeight: FontWeight.w700, fontSize: 11)),
          ),
        ],
      ]),
    );
  }
}
