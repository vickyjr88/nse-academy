import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/theme.dart';
import 'common.dart';

/// The ways into the Stocks, Forex and Crypto hubs and the ebook store, as used on Home and Learn.
class MarketLinks extends StatelessWidget {
  const MarketLinks({super.key});

  static const _links = [
    ('Stocks', Icons.show_chart_rounded, '/hub/stocks'),
    ('Forex', Icons.currency_exchange_rounded, '/hub/forex'),
    ('Crypto', Icons.currency_bitcoin_rounded, '/hub/crypto'),
    ('Ebooks', Icons.auto_stories_rounded, '/store'),
  ];

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Row(children: [
      for (final (label, icon, route) in _links) ...[
        if (route != _links.first.$3) const SizedBox(width: 8),
        Expanded(
          child: Tappable(
            onTap: () => context.push(route),
            child: SurfaceCard(
              padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
              child: Column(children: [
                Icon(icon, color: c.primary, size: 24),
                const SizedBox(height: 6),
                Text(label, style: AppText.caption(c.textPrimary).copyWith(fontWeight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
              ]),
            ),
          ),
        ),
      ],
    ]);
  }
}
