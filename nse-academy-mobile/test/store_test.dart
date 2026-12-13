// The ebook store, add-on courses, the library and the Stocks, Forex and Crypto hubs, driven through the real app
// against a fake server and a fake Play Store.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:nse_academy/app.dart';
import 'package:nse_academy/core/api_client.dart';
import 'package:nse_academy/core/links.dart';
import 'package:nse_academy/data/models/course.dart';
import 'package:nse_academy/data/models/store.dart';
import 'package:nse_academy/data/repositories/auth_repository.dart';
import 'package:nse_academy/features/billing/billing_controller.dart';
import 'package:nse_academy/features/billing/billing_gateway.dart';
import 'package:nse_academy/features/push/push_controller.dart';
import 'package:nse_academy/state/providers.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fixtures.dart';

const _onboarded = {'flutter.settings': '{"onboarded":true,"level":"basics","interests":["analysis"],"theme":"light"}'};

http.Response _json(Object body, [int code = 200]) => http.Response(body is String ? body : jsonEncode(body), code, headers: {'content-type': 'application/json; charset=utf-8'});

class _Gateway implements BillingGateway {
  static const prices = {'ebook_forex_course': 'KES 500.00'};
  final stream = StreamController<List<StorePurchase>>.broadcast();
  final bought = <(String, String)>[];
  final completed = <String>[];

  @override
  Future<bool> get available async => true;
  @override
  Future<List<PlanOffer>> offers() async => const [];
  @override
  Future<List<BookOffer>> bookOffers(Set<String> ids) async => [for (final id in ids) if (prices[id] != null) BookOffer(productId: id, price: prices[id]!)];
  @override
  Stream<List<StorePurchase>> get purchases => stream.stream;
  @override
  Future<bool> buy(PlanOffer offer, {required String accountId}) async => true;
  @override
  Future<bool> buyBook(BookOffer offer, {required String accountId}) async {
    bought.add((offer.productId, accountId));
    return true;
  }

  @override
  Future<void> complete(StorePurchase purchase) async => completed.add(purchase.token);
  @override
  Future<void> restore() async {}
}

class _Api {
  _Api({this.ownsForex = false, this.playStatus = 'owned', this.topicsUp = true, this.tier = 'intermediary', this.serverTier});
  bool ownsForex;
  final String playStatus;
  final bool topicsUp;

  /// The plan the phone is told about, and the one the server enforces when they differ.
  final String tier;
  final String? serverTier;
  final alerts = <Map<String, dynamic>>[
    {'id': 'al1', 'ticker': 'SCOM', 'targetPrice': 30, 'direction': 'ABOVE', 'status': 'triggered', 'triggeredAt': '2026-12-01T10:00:00.000Z'},
  ];
  final seen = <http.Request>[];
  Iterable<http.Request> calls(String method, String path) => seen.where((r) => r.method == method && r.url.path == path);

  Future<http.Response> handle(http.Request r) async {
    seen.add(r);
    final p = r.url.path;
    final ok = r.headers['Authorization'] == 'Bearer tok';
    http.Response member(Object body) => ok ? _json(body) : _json({'message': 'Unauthorized'}, 401);

    if (p == '/api/articles') return _json(articlesJson);
    if (p == '/api/glossary-terms') return _json(glossaryJson);
    if (p == '/api/stock-profiles') return _json(profilesJson);
    if (p == '/api/courses') return _json(_courses);
    if (p == '/api/lessons') return _json({'data': [{'id': 21, 'title': 'The screenshot that hooked you', 'body_markdown': 'PREVIEW: it starts with a screenshot.', 'duration_minutes': 3}]});
    if (p == '/api/topics') return topicsUp ? _json(_topics) : _json({'message': 'not found'}, 404);
    if (p == '/ebook/storefront') return _json(_storefront);
    if (p == '/ebook/status') {
      return member({'library': [if (ownsForex) {'id': 'b-forex', 'name': 'The Forex Blueprint', 'thumbnail': null, 'course_id': 'doc-forex'}]});
    }
    if (p == '/ebook/course-lesson/les-21') return ownsForex ? member({'title': 'The screenshot', 'body': 'FULL TEXT: here is the whole lesson.'}) : _json({'message': 'Buy this course add-on to read the lesson.'}, 403);
    if (p == '/ebook/course-lesson/les-13') {
      return (serverTier ?? tier) == 'premium' ? member({'title': 'Brokers', 'body': 'FULL TEXT: every broker, compared.'}) : _json({'code': 'TIER_REQUIRED', 'message': 'This lesson requires the premium plan.'}, 403);
    }
    if (p == '/ebook/download/b-forex') return member({'download_url': 'https://api.example/ebook/file/t'});
    if (p == '/ebook/play/verify') {
      if (playStatus == 'owned') ownsForex = true;
      return member({'status': playStatus, 'productId': 'b-forex'});
    }
    if (p == '/payments/google/config') return member({'enabled': true, 'accountId': 'acct-hash', 'products': <String>[]});
    if (p == '/users/me') return member({'id': 'u1', 'email': 'jane@example.com', 'name': 'Jane Doe', 'effectiveTier': tier, 'subscription': {'tier': tier}, 'emailVerifiedAt': '2026-12-01T10:00:00.000Z'});
    if (p == '/payments/status') return _json({'effectiveTier': tier, 'tier': tier});
    if (p == '/alerts' && r.method == 'GET') return member(alerts);
    if (p == '/alerts/al1' && r.method == 'PATCH') {
      alerts.first.addAll({...jsonDecode(r.body) as Map<String, dynamic>, 'status': 'pending'});
      return member(alerts.first);
    }
    if (p == '/notifications') return member(<Object>[]);
    if (p == '/notifications/unread-count') return member({'count': 0});
    if (p == '/watchlist' || p == '/watchlist/suggestions') return member(<Object>[]);
    if (p == '/public/market-data') return _json([{'ticker': 'SCOM', 'name': 'Safaricom Ltd', 'price': 28.5, 'changePct': 1.24, 'volume': 12300000, 'updatedAt': '2026-12-01T12:56:00.000Z'}]);
    if (p == '/public/market-data/listed') return _json(<Object>[]);
    if (p == '/public/market-reports/latest') return _json(reportJson);
    if (p == '/devices') return _json({'registered': true});
    return _json({'message': 'not found'}, 404);
  }
}

final _courses = {
  'data': [
    {
      'id': 1, 'documentId': 'doc-guide', 'title': "The Complete Investor's Guide", 'description': '', 'is_addon': null,
      'modules': [{'id': 11, 'title': 'Chapter 1', 'order': 1, 'lessons': [{'id': 12, 'documentId': 'les-12', 'title': 'Why invest', 'duration_minutes': 3, 'is_premium': false}, {'id': 13, 'documentId': 'les-13', 'title': 'Choosing a broker', 'duration_minutes': 3, 'is_premium': true}]}],
    },
    {
      'id': 2, 'documentId': 'doc-forex', 'title': 'Forex: The Honest Blueprint', 'description': 'Start smart.', 'is_addon': true,
      'modules': [{'id': 22, 'title': 'Before you start', 'order': 1, 'lessons': [{'id': 21, 'documentId': 'les-21', 'title': 'The screenshot that hooked you', 'duration_minutes': 3, 'is_premium': true}]}],
    },
  ],
};

const _storefront = {
  'products': [
    {'id': 'b-forex', 'name': 'The Forex Blueprint', 'description': 'The honest guide.', 'price': 500, 'thumbnail': null, 'course_id': 'doc-forex', 'play_product_id': 'ebook_forex_course', 'included_in': <String>[]},
    {'id': 'b-guide', 'name': "The Complete Investor's Guide", 'description': 'Master the market.', 'price': 999, 'thumbnail': null, 'course_id': null, 'play_product_id': null, 'included_in': ['intermediary', 'premium']},
  ],
  'total': 2,
};

const _topics = {
  'checkedOn': '2026-12-11',
  'checkedOnLabel': '11 December 2026',
  'topics': [
    {
      'slug': 'forex', 'category': 'Forex', 'heading': 'Forex trading in Kenya', 'guidesHeading': 'Forex guides and articles',
      'question': 'Is forex trading legal in Kenya?', 'answer': 'Yes, through a broker licensed by the CMA.',
      'facts': [{'text': 'Brokers must be licensed.', 'source': {'label': 'Kenya Law', 'url': 'https://example.org/regs'}}],
      'faqs': [{'q': 'Can I lose money?', 'a': 'Yes, all of it.'}],
      'tools': <Object>[],
      'ebookMatch': 'forex',
    },
  ],
};

Future<ProviderContainer> _launch(WidgetTester tester, _Api api, {_Gateway? gateway, bool signedIn = true}) async {
  SharedPreferences.setMockInitialValues(_onboarded);
  final sp = await SharedPreferences.getInstance();
  tester.view.physicalSize = const Size(390 * 3, 2400 * 3);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final tokens = MemoryTokenStore();
  if (signedIn) await tokens.write('tok');
  final container = ProviderContainer(retry: (_, _) => null, overrides: [
    sharedPrefsProvider.overrideWithValue(sp),
    apiClientProvider.overrideWithValue(ApiClient(client: MockClient(api.handle))),
    tokenStoreProvider.overrideWithValue(tokens),
    billingGatewayProvider.overrideWithValue(gateway ?? _Gateway()),
  ]);
  addTearDown(container.dispose);
  await tester.pumpWidget(UncontrolledProviderScope(container: container, child: const NseAcademyApp()));
  await tester.pumpAndSettle();
  return container;
}

Future<void> _open(WidgetTester tester, String path) async {
  unawaited(GoRouter.of(tester.element(find.byType(Scaffold).first)).push(path));
  await tester.pumpAndSettle();
}

void main() {
  group('rules', () {
    final addon = Course.fromJson((_courses['data']![1]).cast<String, dynamic>());

    test('an add-on course opens only for whoever holds it, whatever their plan', () {
      expect(addon.isAddon, isTrue);
      expect(CourseAccess.canOpenLesson(addon, 21, Tier.premium), isFalse);
      expect(CourseAccess.canOpenLesson(addon, 21, Tier.free, owned: true), isTrue);
    });

    test('the store reads prices, plans and the Play product, and the shelf knows its courses', () {
      final books = parseStore(_storefront);
      expect(books.first.isCourse, isTrue);
      expect(books.first.playProductId, 'ebook_forex_course');
      expect(books.last.includedIn, [Tier.intermediary, Tier.premium]);
      final shelf = Shelf.fromJson({'library': [{'id': 'b-forex', 'name': 'x', 'course_id': 'doc-forex'}]});
      expect(shelf.owns('b-forex'), isTrue);
      expect(shelf.ownsCourse('doc-forex'), isTrue);
      expect(shelf.ownsCourse(null), isFalse);
    });

    test('links written for the website open the matching screen, and never a web purchase page', () {
      expect(linkTarget('/blog/how-to-open-a-cds-account').route, '/article/how-to-open-a-cds-account');
      expect(linkTarget('https://nseacademy.co.ke/companies/kcb').route, '/stock/KCB');
      expect(linkTarget('/forex').route, '/hub/forex');
      expect(linkTarget('https://www.nseacademy.co.ke/pricing').route, '/profile/plan');
      expect(linkTarget('/ebooks/buy/b-forex').route, '/store/b-forex');
      expect(linkTarget('https://nseacademy.co.ke/market-report/2026-12-11').url.toString(), 'https://nseacademy.co.ke/market-report/2026-12-11');
      expect(linkTarget('https://www.cma.or.ke/x').url.toString(), 'https://www.cma.or.ke/x');
      expect(linkTarget('javascript:alert(1)'), (route: null, url: null));
      expect(linkTarget('#section'), (route: null, url: null));
    });

    test('a notification may open the new screens', () {
      for (final r in ['/hub/forex', '/store', '/store/b-forex', '/library']) {
        expect(isAllowedPushRoute(r), isTrue, reason: r);
      }
      expect(isAllowedPushRoute('/storefront-elsewhere'), isFalse);
    });
  });

  group('markets', () {
    testWidgets('Home and Learn lead to the hubs and the store', (tester) async {
      await _launch(tester, _Api());
      expect(find.text('Forex'), findsOneWidget);
      expect(find.text('Crypto'), findsOneWidget);
      await tester.tap(find.descendant(of: find.byType(InkResponse), matching: find.text('Learn')).last);
      await tester.pumpAndSettle();
      expect(find.text('Forex and crypto courses'), findsOneWidget);
      expect(find.text('Forex: The Honest Blueprint'), findsOneWidget);
      expect(find.text('Preview the lessons'), findsOneWidget);
    });

    testWidgets('a hub answers its question with sourced facts, its course, its guide and its questions', (tester) async {
      await _launch(tester, _Api());
      await _open(tester, '/hub/forex');
      expect(find.text('Is forex trading legal in Kenya?'), findsOneWidget);
      expect(find.text('Key facts, checked 11 December 2026'), findsOneWidget);
      expect(find.text('Source: Kenya Law'), findsOneWidget);
      expect(find.text('Forex: The Honest Blueprint'), findsOneWidget);
      expect(find.text('The Forex Blueprint'), findsOneWidget);
      expect(find.text('KES 500.00'), findsOneWidget);
      expect(find.text('Can I lose money?'), findsOneWidget);
    });

    testWidgets('without the website the hub still has its heading, course and guide', (tester) async {
      await _launch(tester, _Api(topicsUp: false));
      await _open(tester, '/hub/forex');
      expect(find.text('Forex trading in Kenya'), findsOneWidget);
      expect(find.textContaining('could not be loaded'), findsOneWidget);
      expect(find.text('The Forex Blueprint'), findsOneWidget);
    });
  });

  group('buying', () {
    testWidgets('Buy starts Google Play with the account id; a confirmed purchase is completed and owned', (tester) async {
      final api = _Api();
      final gw = _Gateway();
      await _launch(tester, api, gateway: gw);
      await _open(tester, '/store/b-forex');
      await tester.tap(find.text('Buy for KES 500.00'));
      await tester.pumpAndSettle();
      expect(gw.bought.single, ('ebook_forex_course', 'acct-hash'));
      gw.stream.add(const [StorePurchase(productId: 'ebook_forex_course', token: 'tk1', outcome: PurchaseOutcome.purchased)]);
      await tester.pumpAndSettle();
      expect(jsonDecode(api.calls('POST', '/ebook/play/verify').single.body), {'purchaseToken': 'tk1', 'playProductId': 'ebook_forex_course'});
      expect(api.calls('POST', '/payments/google/verify'), isEmpty);
      expect(gw.completed, ['tk1']);
      expect(find.text('Open the course'), findsOneWidget);
      expect(find.text('Download the ebook'), findsOneWidget);
    });

    testWidgets('a second payment for an owned book is not completed, so Google refunds it', (tester) async {
      final api = _Api(playStatus: 'duplicate');
      final gw = _Gateway();
      await _launch(tester, api, gateway: gw);
      await _open(tester, '/store/b-forex');
      gw.stream.add(const [StorePurchase(productId: 'ebook_forex_course', token: 'tk2', outcome: PurchaseOutcome.purchased)]);
      await tester.pumpAndSettle();
      expect(gw.completed, isEmpty);
      expect(find.textContaining('refund this payment'), findsOneWidget);
    });

    testWidgets('a book with no Play product is listed with no way to buy it here', (tester) async {
      await _launch(tester, _Api());
      await _open(tester, '/store/b-guide');
      expect(find.textContaining('Buy for'), findsNothing);
      expect(find.textContaining('not on sale in the app'), findsOneWidget);
      expect(find.text('Included at no extra cost with the Intermediary and Premium plans.'), findsOneWidget);
    });

    testWidgets('signed out, buying asks to sign in first', (tester) async {
      await _launch(tester, _Api(), signedIn: false);
      await _open(tester, '/store/b-forex');
      expect(find.text('Sign in to buy · KES 500.00'), findsOneWidget);
    });

    testWidgets('the library lists what is owned and asks the server for the download', (tester) async {
      final api = _Api(ownsForex: true);
      await _launch(tester, api);
      await _open(tester, '/library');
      expect(find.text('The Forex Blueprint'), findsOneWidget);
      expect(find.text('Open course'), findsOneWidget);
      await tester.tap(find.text('Download'));
      await tester.pumpAndSettle();
      expect(api.calls('GET', '/ebook/download/b-forex'), hasLength(1));
    });
  });

  group('add-on lessons', () {
    testWidgets('without the course, a lesson shows its preview and how to get the rest', (tester) async {
      final api = _Api();
      await _launch(tester, api);
      await _open(tester, '/lesson/2/21');
      expect(find.textContaining('PREVIEW:'), findsOneWidget);
      expect(find.textContaining('FULL TEXT'), findsNothing);
      expect(find.text('Get it for KES 500.00'), findsOneWidget);
      expect(find.text('Mark as done'), findsNothing);
      expect(api.calls('GET', '/ebook/course-lesson/les-21'), isEmpty);
    });

    testWidgets('with the course, the whole lesson comes from the API and can be marked done', (tester) async {
      await _launch(tester, _Api(ownsForex: true));
      await _open(tester, '/lesson/2/21');
      expect(find.textContaining('FULL TEXT'), findsOneWidget);
      expect(find.textContaining('PREVIEW:'), findsNothing);
      expect(find.textContaining('comes with the course'), findsNothing);
    });
  });

  group('premium lessons', () {
    testWidgets('a premium member gets the whole lesson from the API', (tester) async {
      final api = _Api(tier: 'premium');
      await _launch(tester, api);
      await _open(tester, '/lesson/1/13');
      expect(find.textContaining('FULL TEXT'), findsOneWidget);
      expect(find.textContaining('PREVIEW:'), findsNothing);
      // A lesson that counts offers to be marked done, or has marked itself once read to the end.
      expect(find.textContaining(RegExp('Mark as done|Lesson complete')), findsOneWidget);
      expect(api.calls('GET', '/ebook/course-lesson/les-13'), isNotEmpty);
    });

    testWidgets('a plan the server no longer honours shows the preview and the way to renew', (tester) async {
      await _launch(tester, _Api(tier: 'premium', serverTier: 'free'));
      await _open(tester, '/lesson/1/13');
      expect(find.textContaining('PREVIEW:'), findsOneWidget);
      expect(find.textContaining('FULL TEXT'), findsNothing);
      expect(find.text('The rest of this lesson needs a plan'), findsOneWidget);
      expect(find.text('Mark as done'), findsNothing);
    });

    testWidgets('a free lesson is read from the CMS and never asks the API', (tester) async {
      final api = _Api(tier: 'premium');
      await _launch(tester, api);
      await _open(tester, '/lesson/1/12');
      expect(find.textContaining('PREVIEW:'), findsOneWidget);
      expect(api.calls('GET', '/ebook/course-lesson/les-12'), isEmpty);
    });
  });

  testWidgets('an alert can be changed, which arms it again', (tester) async {
    final api = _Api();
    await _launch(tester, api);
    await _open(tester, '/tools/alerts');
    await tester.tap(find.byTooltip('Edit alert'));
    await tester.pumpAndSettle();
    expect(find.text('Edit the SCOM alert'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Price (KES)'), '33.5');
    await tester.tap(find.text('Save changes'));
    await tester.pumpAndSettle();
    expect(jsonDecode(api.calls('PATCH', '/alerts/al1').single.body), {'targetPrice': 33.5, 'direction': 'ABOVE'});
  });
}
