import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:nse_academy/app.dart';
import 'package:nse_academy/core/api_client.dart';
import 'package:nse_academy/data/repositories/auth_repository.dart';
import 'package:nse_academy/features/tools/tools_screen.dart';
import 'package:nse_academy/state/providers.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fixtures.dart';

const _onboarded = {'flutter.settings': '{"onboarded":true,"level":"basics","interests":["analysis"],"theme":"light"}'};

http.Response _json(Object body, [int code = 200]) => http.Response(body is String ? body : jsonEncode(body), code, headers: {'content-type': 'application/json; charset=utf-8'});

/// What the fake API remembers, so a test can see what the app asked for.
class _Api {
  _Api({this.verified = true, List<Map<String, dynamic>>? watch, this.suggestions = const [], this.correction}) : watch = watch ?? [];
  bool verified;
  final String? correction;
  final List<Map<String, dynamic>> watch;
  final List<Map<String, dynamic>> suggestions;
  final seen = <http.Request>[];
  Iterable<http.Request> calls(String method, String path) => seen.where((r) => r.method == method && r.url.path == path);
}

final _quotes = [
  {'ticker': 'SCOM', 'name': 'Safaricom Ltd', 'price': 28.5, 'changePct': 1.24, 'volume': 12300000, 'updatedAt': '2026-12-01T12:56:00.000Z'},
  {'ticker': 'DCON', 'name': 'Deacons East Africa', 'price': 2.1, 'changePct': 0, 'volume': 0, 'updatedAt': '2026-12-01T12:56:00.000Z'},
  {'ticker': 'ALP', 'name': 'ALP Industrial I-REIT', 'price': 0.95, 'changePct': 0.5, 'volume': 1000, 'updatedAt': '2026-12-01T12:56:00.000Z'},
];

final _listed = [
  {'ticker': 'SCOM', 'name': 'Safaricom', 'sector': 'Telecommunications'},
  {'ticker': 'DCON', 'name': 'Deacons East Africa', 'sector': 'Retail'},
  {'ticker': 'ALP', 'name': 'ALP Industrial I-REIT', 'sector': 'Real Estate Investment Trust'},
  {'ticker': 'QMRT', 'name': 'Quickmart Kenya', 'sector': 'Retail'},
];

final _calendar = {
  'today': '2026-12-02',
  'upcoming': [
    {'id': 'a1', 'ticker': 'SCOM', 'kind': 'DIVIDEND', 'headline': 'Interim dividend of KSh 1.75', 'amountKes': 1.75, 'booksCloseOn': '2026-12-15', 'paymentOn': '2027-01-14', 'sourceUrl': null},
  ],
  'recent': <Object>[],
};

final _trades = {
  'data': [
    {'id': 't1', 'brokerId': 'b1', 'broker': {'name': 'Equity Bank'}, 'ticker': 'SCOM', 'side': 'SELL', 'quantity': 1000, 'pricePerShare': 30.0, 'feesKes': 300.0, 'totalKes': 29700.0, 'tradeDate': '2026-07-14T00:00:00.000Z', 'source': 'CDSC_IMPORT', 'priceEstimated': true},
    {'id': 't2', 'brokerId': 'b1', 'broker': {'name': 'Equity Bank'}, 'ticker': 'KCB', 'side': 'BUY', 'quantity': 200, 'pricePerShare': 93.75, 'feesKes': 187.5, 'totalKes': 18937.5, 'tradeDate': '2026-07-10T00:00:00.000Z', 'source': 'MANUAL', 'priceEstimated': false},
  ],
  'total': 2,
  'page': 1,
  'limit': 50,
  'totalPages': 1,
  'summary': {'count': 2, 'buys': 1, 'sells': 1, 'boughtKes': 18937.5, 'soldKes': 29700.0, 'feesKes': 487.5, 'estimatedCount': 1},
  'tickers': ['KCB', 'SCOM'],
};

Future<http.Response> Function(http.Request) _server(_Api api) {
  return (r) async {
    api.seen.add(r);
    final p = r.url.path;
    final ok = r.headers['Authorization'] == 'Bearer tok';
    http.Response member(Object body) => ok ? _json(body) : _json({'message': 'Unauthorized'}, 401);

    if (p == '/api/articles') return _json(articlesJson);
    if (p == '/api/glossary-terms') return _json(glossaryJson);
    if (p == '/api/stock-profiles') return _json(profilesJson);
    if (p == '/api/courses') return _json(coursesJson);
    if (p == '/public/market-data') return _json(_quotes);
    if (p == '/public/market-data/listed') return _json(_listed);
    if (p == '/public/market-data/DCON') return _json({'ticker': 'DCON', 'name': 'Deacons', 'price': 2.1, 'currency': 'KES', 'priceDate': '2026-08-18', 'staleSince': '2026-08-18'});
    if (p == '/public/market-data/ALP') return _json({'ticker': 'ALP', 'name': 'ALP', 'price': 0.95, 'currency': 'USD', 'priceDate': '2026-12-01', 'staleSince': null});
    if (p == '/public/market-data/SCOM') return _json({'ticker': 'SCOM', 'name': 'Safaricom', 'price': 28.5, 'currency': 'KES', 'priceDate': '2026-12-01', 'staleSince': null});
    if (p.startsWith('/public/market-data/') && p.endsWith('/history')) return _json(historyJson(p.split('/')[3]));
    if (p == '/public/market-reports/latest') return _json(api.correction == null ? reportJson : {...(jsonDecode(reportJson) as Map<String, dynamic>), 'correction': api.correction});
    if (p == '/public/corporate-actions') return _json(_calendar);
    if (p == '/public/corporate-actions/SCOM') return _json(_calendar['upcoming']!);
    if (p.startsWith('/public/corporate-actions/')) return _json(<Object>[]);

    if (p == '/users/me') {
      return member({'id': 'u1', 'email': 'jane@example.com', 'name': 'Jane Doe', 'effectiveTier': 'premium', 'subscription': {'tier': 'premium'}, 'emailVerifiedAt': api.verified ? '2026-12-01T10:00:00.000Z' : null});
    }
    if (p == '/payments/status') return _json({'effectiveTier': 'premium', 'tier': 'premium'});
    if (p == '/auth/resend-verification') return member({'verified': false});
    if (p == '/watchlist/suggestions') return member(api.suggestions);
    if (p == '/watchlist' && r.method == 'GET') return member(api.watch);
    if (p == '/watchlist' && r.method == 'POST') {
      for (final t in (jsonDecode(r.body)['tickers'] as List)) {
        api.watch.add({'ticker': t, 'name': t, 'price': 1.0, 'changePct': 0.0, 'updatedAt': null});
      }
      return member(api.watch);
    }
    if (p.startsWith('/watchlist/') && r.method == 'PUT') {
      final t = p.split('/').last;
      api.watch.add({'ticker': t, 'name': t, 'price': 28.5, 'changePct': 1.2, 'updatedAt': null});
      return member(api.watch);
    }
    if (p.startsWith('/watchlist/') && r.method == 'DELETE') {
      api.watch.removeWhere((w) => w['ticker'] == p.split('/').last);
      return member(api.watch);
    }
    if (p == '/journal/portfolio') return member({'positions': [], 'consolidated': [], 'totalCostBasisKes': 0, 'totalMarketValueKes': 0, 'totalUnrealizedGainKes': 0});
    if (p == '/journal/trades') return member(_trades);
    if (p == '/journal/realized-gains') return member({'totalRealizedGainKes': 4800, 'includesEstimates': true, 'estimatedGainKes': 4700, 'byTicker': [{'ticker': 'SCOM', 'realizedGainKes': 4800, 'proceedsKes': 29700, 'costBasisKes': 24900, 'tradeCount': 1, 'estimated': true}], 'trades': []});
    if (p == '/journal/dividends' || p == '/journal/dividends/yield-on-cost') return member(<Object>[]);
    if (p == '/allocation') return member({'valueKes': 0, 'rows': [], 'sectors': [], 'targets': []});
    if (p == '/alerts' || p == '/notifications') return member(<Object>[]);
    if (p == '/notifications/unread-count') return member({'count': 0});
    if (p == '/portfolio-watch') return member({'enabled': false, 'result': null, 'fresh': []});
    if (p == '/brokers') return _json([{'id': 'b1', 'name': 'Equity Bank', 'feePercent': 1.0, 'cdsRequired': true}]);
    if (p == '/digest') return _json({'enabled': true});
    if (p == '/devices') return _json({'registered': true});
    return http.Response('{"message":"not found"}', 404);
  };
}

Future<void> _launch(WidgetTester tester, _Api api, {bool signedIn = true, List<Override> overrides = const []}) async {
  SharedPreferences.setMockInitialValues(_onboarded);
  final sp = await SharedPreferences.getInstance();
  tester.view.physicalSize = const Size(390 * 3, 844 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final tokens = MemoryTokenStore();
  if (signedIn) await tokens.write('tok');
  await tester.pumpWidget(ProviderScope(
    retry: (_, _) => null,
    overrides: [
      sharedPrefsProvider.overrideWithValue(sp),
      apiClientProvider.overrideWithValue(ApiClient(client: MockClient(_server(api)))),
      tokenStoreProvider.overrideWithValue(tokens),
      ...overrides,
    ],
    child: const NseAcademyApp(),
  ));
  await tester.pumpAndSettle();
}

Future<void> _go(WidgetTester tester, String path) async {
  GoRouter.of(tester.element(find.byType(Scaffold).first)).go(path);
  await tester.pumpAndSettle();
}

Future<void> _openTool(WidgetTester tester, String title) async {
  await tester.tap(find.descendant(of: find.byType(InkResponse), matching: find.text('Tools')).last);
  await tester.pumpAndSettle();
  final list = find.descendant(of: find.byType(ToolsScreen), matching: find.byType(Scrollable)).first;
  await tester.drag(list, const Offset(0, 3000));
  await tester.pumpAndSettle();
  await tester.scrollUntilVisible(find.text(title), 200, scrollable: list);
  await tester.tap(find.text(title));
  await tester.pumpAndSettle();
}

void main() {
  group('stock page', () {
    testWidgets('a price that has not moved for weeks is shown as the last recorded price, not a live one', (tester) async {
      await _launch(tester, _Api(), signedIn: false);
      await _go(tester, '/stock/DCON');
      expect(find.text('LAST RECORDED PRICE'), findsOneWidget);
      expect(find.textContaining('No new price since Tue 18 Aug 2026'), findsOneWidget);
      expect(find.text('Price from Tue 18 Aug 2026'), findsOneWidget);
      expect(find.text('Day change'), findsNothing);
      expect(find.text('Previous close'), findsNothing);
    });

    testWidgets('a live shilling price shows the day move and no warning', (tester) async {
      await _launch(tester, _Api(), signedIn: false);
      await _go(tester, '/stock/SCOM');
      expect(find.text('KES 28.50'), findsOneWidget);
      expect(find.text('LAST RECORDED PRICE'), findsNothing);
      expect(find.text('Day change'), findsOneWidget);
    });

    testWidgets('a dollar counter is priced in US dollars, never shillings', (tester) async {
      await _launch(tester, _Api(), signedIn: false);
      await _go(tester, '/stock/ALP');
      expect(find.text('US\$ 0.95'), findsOneWidget);
      expect(find.text('KES 0.95'), findsNothing);
    });

    testWidgets('a listed company with no price yet still has a page, and says so', (tester) async {
      await _launch(tester, _Api(), signedIn: false);
      await _go(tester, '/stock/QMRT');
      expect(find.text('Quickmart Kenya'), findsOneWidget);
      expect(find.text('No price recorded yet'), findsOneWidget);
      expect(find.text('Day change'), findsNothing);
    });

    testWidgets("a company's dividends and announcements are listed on its page", (tester) async {
      await _launch(tester, _Api(), signedIn: false);
      await _go(tester, '/stock/SCOM');
      await tester.scrollUntilVisible(find.text('Dividends and announcements'), 300, scrollable: find.byType(Scrollable).first);
      expect(find.text('Interim dividend of KSh 1.75'), findsOneWidget);
      expect(find.text('in 13 days'), findsOneWidget);
    });

    testWidgets('the stocks list shows an unpriced company as having no price, and a dollar counter in dollars', (tester) async {
      await _launch(tester, _Api(), signedIn: false);
      await _go(tester, '/stocks');
      expect(find.text('No price yet'), findsOneWidget);
      expect(find.text('US\$ 0.95'), findsOneWidget);
    });
  });

  group('dividend calendar', () {
    testWidgets('lists what is coming up, with the register countdown', (tester) async {
      await _launch(tester, _Api(), signedIn: false);
      await _openTool(tester, 'Dividend calendar');
      expect(find.text('Coming up'), findsOneWidget);
      expect(find.text('Interim dividend of KSh 1.75'), findsOneWidget);
      expect(find.text('KSh 1.75'), findsOneWidget);
      expect(find.text('Tue 15 Dec 2026'), findsOneWidget);
      expect(find.text('in 13 days'), findsOneWidget);
      expect(find.text('How dividend dates work'), findsOneWidget);
    });

    testWidgets('a signed-out member who taps Follow is sent to sign in', (tester) async {
      await _launch(tester, _Api(), signedIn: false);
      await _openTool(tester, 'Dividend calendar');
      await tester.tap(find.text('Follow'));
      await tester.pumpAndSettle();
      expect(find.text('New here? Create a free account'), findsOneWidget);
    });
  });

  group('watchlist', () {
    testWidgets('shows the stocks followed with their price in the right currency, and removes one', (tester) async {
      final api = _Api(watch: [
        {'ticker': 'SCOM', 'name': 'Safaricom', 'price': 28.5, 'changePct': 1.24, 'updatedAt': null},
        {'ticker': 'ALP', 'name': 'ALP Industrial I-REIT', 'price': 0.95, 'changePct': null, 'updatedAt': null},
      ]);
      await _launch(tester, api);
      await _openTool(tester, 'Watchlist');
      expect(find.text('Following (2)'), findsOneWidget);
      expect(find.text('KES 28.50'), findsOneWidget);
      expect(find.text('US\$ 0.95'), findsOneWidget);
      expect(find.text('no trade'), findsOneWidget);
      await tester.tap(find.byTooltip('Stop following SCOM'));
      await tester.pumpAndSettle();
      expect(api.calls('DELETE', '/watchlist/SCOM'), hasLength(1));
      expect(find.text('Following (1)'), findsOneWidget);
    });

    testWidgets('searching by name finds a stock and follows it', (tester) async {
      final api = _Api();
      await _launch(tester, api);
      await _openTool(tester, 'Watchlist');
      expect(find.textContaining('Nothing yet'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'safaricom');
      await tester.pumpAndSettle();
      await tester.tap(find.text('Follow'));
      await tester.pumpAndSettle();
      expect(api.calls('PUT', '/watchlist/SCOM'), hasLength(1));
      expect(find.text('Following (1)'), findsOneWidget);
    });

    testWidgets('signed out, it explains itself instead of showing an error', (tester) async {
      await _launch(tester, _Api(), signedIn: false);
      await _openTool(tester, 'Watchlist');
      expect(find.text('Your watchlist'), findsOneWidget);
      expect(find.textContaining('evening email'), findsOneWidget);
    });
  });

  group('home', () {
    testWidgets('a member who has not confirmed their email is told, and can ask for a new link', (tester) async {
      final api = _Api(verified: false);
      await _launch(tester, api);
      expect(find.textContaining('Confirm your email.'), findsOneWidget);
      await tester.tap(find.text('Send it again'));
      await tester.pumpAndSettle();
      expect(api.calls('POST', '/auth/resend-verification'), hasLength(1));
      expect(find.text('Sent. Check your inbox, and your spam folder.'), findsOneWidget);
    });

    testWidgets('no banner once the email is confirmed, or when signed out', (tester) async {
      await _launch(tester, _Api(verified: true));
      expect(find.textContaining('Confirm your email.'), findsNothing);
      await _launch(tester, _Api(verified: false), signedIn: false);
      expect(find.textContaining('Confirm your email.'), findsNothing);
    });

    testWidgets('a member who follows nothing is offered the most traded stocks, and follows the first three in one tap', (tester) async {
      final api = _Api(suggestions: [
        for (final t in ['SCOM', 'EQTY', 'KCB', 'EABL']) {'ticker': t, 'name': '$t Ltd'},
      ]);
      await _launch(tester, api);
      expect(find.text('Which stocks do you follow?'), findsOneWidget);
      await tester.tap(find.text('Follow 3 stocks'));
      await tester.pumpAndSettle();
      final posts = api.calls('POST', '/watchlist');
      expect(posts, hasLength(1));
      expect((jsonDecode(posts.single.body)['tickers'] as List).toSet(), {'SCOM', 'EQTY', 'KCB'});
      expect(find.text('Which stocks do you follow?'), findsNothing);
    });

    testWidgets('a report that was corrected says so above the daily tip', (tester) async {
      await _launch(tester, _Api(correction: 'The first version used Wednesday\'s prices.'), signedIn: false);
      expect(find.textContaining('Correction.'), findsOneWidget);
      expect(find.textContaining('used Wednesday'), findsOneWidget);
    });

    testWidgets('no correction note on a report that was not corrected', (tester) async {
      await _launch(tester, _Api(), signedIn: false);
      expect(find.textContaining('Correction.'), findsNothing);
    });

    testWidgets('no prompt for a member who already follows something', (tester) async {
      await _launch(tester, _Api(watch: [{'ticker': 'SCOM', 'name': 'Safaricom', 'price': 28.5, 'changePct': 0.0, 'updatedAt': null}], suggestions: [{'ticker': 'SCOM', 'name': 'Safaricom'}]));
      expect(find.text('Which stocks do you follow?'), findsNothing);
    });
  });

  group('trades tab', () {
    testWidgets('shows the totals, tags a trade found on a statement as an estimate, and filters by side', (tester) async {
      final api = _Api();
      await _launch(tester, api);
      await _go(tester, '/tools/portfolio');
      await tester.tap(find.text('Trades'));
      await tester.pumpAndSettle();
      expect(find.text('Trades'), findsWidgets);
      expect(find.text('KES 29,700.00'), findsWidgets); // sold
      expect(find.text('ESTIMATE'), findsWidgets);
      expect(find.textContaining('from statement'), findsOneWidget);
      await tester.tap(find.text('Sells'));
      await tester.pumpAndSettle();
      final filtered = api.seen.where((r) => r.url.path == '/journal/trades' && r.url.queryParameters['side'] == 'SELL');
      expect(filtered, isNotEmpty);
    });

    testWidgets('the realised gain says how much of it is an estimate', (tester) async {
      await _launch(tester, _Api());
      await _go(tester, '/tools/portfolio');
      await tester.ensureVisible(find.text('Gains'));
      await tester.tap(find.text('Gains'));
      await tester.pumpAndSettle();
      expect(find.textContaining('of this is estimated'), findsOneWidget);
      expect(find.text('ESTIMATE'), findsWidgets);
    });
  });
}
