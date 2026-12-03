import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/format.dart';
import '../../core/theme.dart';
import '../../data/models/course.dart';
import '../../data/models/stock.dart';
import '../../data/models/watchlist.dart';
import '../../state/providers.dart';
import '../../widgets/cards.dart';
import '../../widgets/common.dart';
import '../../widgets/follow_button.dart';
import '../../widgets/member_widgets.dart';

/// Stocks that match a search, by name or code. Pure so it can be tested.
List<Stock> searchStocks(List<Stock> all, String query, {int limit = 8}) {
  final q = query.trim().toLowerCase();
  if (q.isEmpty) return const [];
  return all.where((s) => s.ticker.toLowerCase().contains(q) || s.name.toLowerCase().contains(q)).take(limit).toList();
}

String watchDayLabel(double? pct) => pct == null ? 'no trade' : signedPct(pct);

/// The stocks the member follows. They are what the evening digest is about. Free for every member.
class WatchlistScreen extends ConsumerStatefulWidget {
  const WatchlistScreen({super.key});

  @override
  ConsumerState<WatchlistScreen> createState() => _WatchlistScreenState();
}

class _WatchlistScreenState extends ConsumerState<WatchlistScreen> {
  final _query = TextEditingController();

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Scaffold(
      appBar: AppBar(title: Text('Watchlist', style: AppText.h3(c.textPrimary))),
      body: PlanGate(
        required: Tier.free,
        title: 'Your watchlist',
        icon: Icons.star_rounded,
        pitch: const ['Follow the stocks you care about.', 'Their closing price and move go into your evening email, so it is about your stocks and not just the market.', 'Free for every member.'],
        child: MemberAsync<List<WatchEntry>>(
          value: ref.watch(watchlistProvider),
          onRetry: () => ref.invalidate(watchlistProvider),
          builder: (list) {
            final followed = {for (final w in list) w.ticker};
            final stocks = ref.watch(stocksProvider).value?.value ?? const <Stock>[];
            final matches = searchStocks(stocks, _query.text);
            final suggestions = ref.watch(watchSuggestionsProvider).value ?? const <WatchSuggestion>[];
            return RefreshIndicator(
              onRefresh: () async {
                ref.invalidate(watchlistProvider);
                await ref.read(watchlistProvider.future);
              },
              child: ListView(padding: const EdgeInsets.fromLTRB(Gap.screen, 4, Gap.screen, 32), children: [
                Text('The stocks you follow appear in your evening digest, with their closing price and move.', style: AppText.bodySmall(c.textSecondary)),
                const SizedBox(height: 16),
                TextField(
                  controller: _query,
                  onChanged: (_) => setState(() {}),
                  textInputAction: TextInputAction.search,
                  decoration: const InputDecoration(prefixIcon: Icon(Icons.search_rounded), hintText: 'Search by name or code, e.g. Safaricom or SCOM'),
                ),
                if (matches.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  SurfaceCard(
                    padding: EdgeInsets.zero,
                    child: Column(children: [
                      for (var i = 0; i < matches.length; i++) ...[
                        if (i > 0) Divider(height: 1, color: c.border),
                        ListTile(
                          dense: true,
                          title: Text(matches[i].ticker, style: AppText.body(c.textPrimary).copyWith(fontWeight: FontWeight.w700)),
                          subtitle: Text(matches[i].name, maxLines: 1, overflow: TextOverflow.ellipsis, style: AppText.caption(c.textSecondary)),
                          trailing: FollowChip(ticker: matches[i].ticker),
                        ),
                      ],
                    ]),
                  ),
                ] else if (_query.text.trim().isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text('No stock matches that.', style: AppText.bodySmall(c.textSecondary)),
                ],
                if (suggestions.isNotEmpty && list.length < 5) ...[
                  const SizedBox(height: 16),
                  Text('Most traded lately', style: AppText.caption(c.textSecondary)),
                  const SizedBox(height: 8),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    for (final s in suggestions)
                      FilterChip(
                        label: Text('${followed.contains(s.ticker) ? '✓ ' : '+ '}${s.ticker}'),
                        selected: followed.contains(s.ticker),
                        tooltip: s.name,
                        showCheckmark: false,
                        onSelected: (_) => toggleFollow(context, ref, s.ticker, following: followed.contains(s.ticker)),
                      ),
                  ]),
                ],
                const SizedBox(height: Gap.section),
                Text('Following (${list.length})', style: AppText.h3(c.textPrimary)),
                const SizedBox(height: 10),
                if (list.isEmpty)
                  const SurfaceCard(child: Text('Nothing yet. Search above or pick a few of the most traded, and they will be in tonight\'s digest.'))
                else
                  for (final w in list)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Tappable(
                        onTap: () => context.push('/stock/${w.ticker}'),
                        child: SurfaceCard(
                          padding: const EdgeInsets.fromLTRB(14, 10, 4, 10),
                          child: Row(children: [
                            Expanded(
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(w.ticker, style: AppText.body(c.textPrimary).copyWith(fontWeight: FontWeight.w700)),
                                if (w.name.isNotEmpty && w.name != w.ticker) Text(w.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: AppText.caption(c.textSecondary)),
                              ]),
                            ),
                            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                              Text(w.price == null ? '–' : formatMoney(w.price!, currency: currencyFor(w.ticker)), style: AppText.metric(c.textPrimary).copyWith(fontSize: 14)),
                              w.changePct == null ? Text('no trade', style: AppText.caption(c.textMuted)) : ChangeText(w.changePct!),
                            ]),
                            IconButton(tooltip: 'Stop following ${w.ticker}', icon: Icon(Icons.close_rounded, color: c.textMuted), onPressed: () => toggleFollow(context, ref, w.ticker, following: true)),
                          ]),
                        ),
                      ),
                    ),
                const SizedBox(height: 8),
                Text('Prices are delayed and for information only. Not investment advice.', style: AppText.caption(c.textMuted)),
              ]),
            );
          },
        ),
      ),
    );
  }
}
