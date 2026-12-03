import 'package:flutter_test/flutter_test.dart';
import 'package:nse_academy/core/format.dart';
import 'package:nse_academy/data/models/corporate_action.dart';
import 'package:nse_academy/data/models/market_report.dart';
import 'package:nse_academy/data/models/member.dart';
import 'package:nse_academy/data/models/stock.dart';
import 'package:nse_academy/data/models/watchlist.dart';
import 'package:nse_academy/features/stocks/stocks_screen.dart';
import 'package:nse_academy/features/tools/dividends_screen.dart';
import 'package:nse_academy/features/tools/watchlist_screen.dart';

Quote q(String t, double price, {double pct = 0, double vol = 1000}) => Quote(ticker: t, name: '$t Ltd', price: price, changePct: pct, volume: vol);

void main() {
  group('currency', () {
    test('only the dollar counters are in US dollars', () {
      expect(currencyFor('ALP'), 'USD');
      expect(currencyFor(' trfc '), 'USD');
      expect(currencyFor('SCOM'), 'KES');
    });

    test('formatMoney names the currency', () {
      expect(formatMoney(12.5), 'KES 12.50');
      expect(formatMoney(0.95, currency: 'USD'), 'US\$ 0.95');
    });
  });

  group('every code the feed carries', () {
    test('a listed code with no price still gets an entry, marked as unpriced', () {
      final stocks = mergeStocks([q('SCOM', 28.5)], const [], const [ListedCode(ticker: 'SCOM', name: 'Safaricom'), ListedCode(ticker: 'ALP', name: 'ALP Industrial I-REIT', sector: 'Real Estate Investment Trust')]);
      expect(stocks.map((s) => s.ticker), ['ALP', 'SCOM']);
      final alp = stocks.first;
      expect(alp.hasPrice, isFalse);
      expect(alp.sector, 'Real Estate Investment Trust');
      expect(alp.currency, 'USD');
      expect(stocks.last.hasPrice, isTrue);
    });

    test('a priced code is never duplicated by the listed list', () {
      final stocks = mergeStocks([q('KCB', 38.9)], const [], const [ListedCode(ticker: 'KCB', name: 'KCB')]);
      expect(stocks, hasLength(1));
    });

    test('the profile name and sector win over the feed for an unpriced code', () {
      final stocks = mergeStocks(const [], const [StockProfile(ticker: 'QMRT', companyName: 'Quickmart Kenya', sector: 'Retail', description: 'd')], const [ListedCode(ticker: 'QMRT', name: 'QMRT LTD')]);
      expect(stocks.single.name, 'Quickmart Kenya');
      expect(stocks.single.sector, 'Retail');
    });

    test('parseListed reads the endpoint and drops blank codes', () {
      final l = parseListed([
        {'ticker': 'scom', 'name': 'Safaricom', 'sector': 'Telecom'},
        {'ticker': '', 'name': 'x'},
      ]);
      expect(l.single.ticker, 'SCOM');
      expect(l.single.sector, 'Telecom');
    });

    test('rankings put companies with no price after the priced ones', () {
      final stocks = mergeStocks([q('KCB', 38.9, pct: -0.5), q('SCOM', 28.5, pct: 1.2)], const [], const [ListedCode(ticker: 'ALP', name: 'ALP')]);
      expect(filterStocks(stocks, sort: StockSort.gainers).map((s) => s.ticker), ['SCOM', 'KCB', 'ALP']);
      expect(filterStocks(stocks, sort: StockSort.losers).map((s) => s.ticker), ['KCB', 'SCOM', 'ALP']);
      expect(filterStocks(stocks, sort: StockSort.traded).last.ticker, 'ALP');
    });
  });

  group('quote status', () {
    test('a price that has not moved for over a week is stale, and says since when', () {
      final s = QuoteStatus.fromJson({'ticker': 'dcon', 'currency': 'KES', 'priceDate': '2026-08-18', 'staleSince': '2026-08-18'});
      expect(s.isStale, isTrue);
      expect(s.ticker, 'DCON');
      expect(s.staleSince, DateTime(2026, 8, 18));
    });

    test('a live price is not stale, and the currency defaults to shillings', () {
      final s = QuoteStatus.fromJson({'ticker': 'KCB', 'priceDate': '2026-12-01', 'staleSince': null});
      expect(s.isStale, isFalse);
      expect(s.currency, 'KES');
      expect(QuoteStatus.fromJson({'ticker': 'ALP', 'currency': 'USD'}).currency, 'USD');
    });
  });

  group('watchlist', () {
    test('parses followed stocks, with or without a price', () {
      final w = parseWatchlist([
        {'ticker': 'scom', 'name': 'Safaricom', 'price': 28.5, 'changePct': 1.2, 'updatedAt': '2026-12-01T12:00:00Z'},
        {'ticker': 'ALP', 'name': 'ALP', 'price': null, 'changePct': null, 'updatedAt': null},
      ]);
      expect(w.map((e) => e.ticker), ['SCOM', 'ALP']);
      expect(w.last.price, isNull);
      expect(watchDayLabel(w.last.changePct), 'no trade');
      expect(watchDayLabel(1.2), '+1.20%');
    });

    test('tolerates a body that is not a list', () {
      expect(parseWatchlist({'message': 'x'}), isEmpty);
      expect(parseSuggestions(null), isEmpty);
    });

    test('the search matches name or code, ignoring case, and is capped', () {
      final stocks = mergeStocks([q('SCOM', 28.5), q('SCBK', 300), q('KCB', 38.9)], const [], const []);
      expect(searchStocks(stocks, 'sc').map((s) => s.ticker), ['SCBK', 'SCOM']);
      expect(searchStocks(stocks, 'kcb ltd').map((s) => s.ticker), ['KCB']);
      expect(searchStocks(stocks, '   '), isEmpty);
      expect(searchStocks(stocks, 'ltd', limit: 2), hasLength(2));
    });
  });

  group('dividend calendar', () {
    final json = {
      'today': '2026-12-02',
      'upcoming': [
        {'id': 'a1', 'ticker': 'imh', 'kind': 'DIVIDEND', 'headline': 'Interim dividend', 'amountKes': 1.75, 'booksCloseOn': '2026-12-15', 'paymentOn': '2027-01-14', 'sourceUrl': 'https://example.com/n'},
      ],
      'recent': [
        {'id': 'a2', 'ticker': 'CARB', 'kind': 'BONUS', 'headline': 'Bonus', 'amountKes': null, 'booksCloseOn': '2026-11-27', 'paymentOn': null},
      ],
    };

    test('reads upcoming and recent announcements', () {
      final cal = DividendCalendar.fromJson(json);
      expect(cal.upcoming.single.ticker, 'IMH');
      expect(cal.upcoming.single.amount, 1.75);
      expect(cal.upcoming.single.kindLabel, 'Dividend');
      expect(cal.recent.single.kindLabel, 'Bonus issue');
      expect(cal.recent.single.amount, isNull);
    });

    test('counts the days to the register closing from the server date', () {
      final cal = DividendCalendar.fromJson(json);
      expect(cal.upcoming.single.daysToRegisterClose(cal.today), 13);
      expect(cal.recent.single.daysToRegisterClose(cal.today), isNull); // already closed
    });

    test('the countdown reads like a person would say it', () {
      expect(registerCountdown(0), 'today');
      expect(registerCountdown(1), 'tomorrow');
      expect(registerCountdown(5), 'in 5 days');
      expect(registerCountdown(null), isNull);
    });

    test('an unknown kind is just an announcement, and a missing calendar is empty', () {
      expect(CorporateAction.fromJson({'ticker': 'X', 'kind': 'ODD'}).kindLabel, 'Announcement');
      final empty = DividendCalendar.fromJson(null);
      expect(empty.upcoming, isEmpty);
      expect(empty.recent, isEmpty);
    });

    test('a date prints without slipping a day', () {
      expect(formatDay(DateTime.parse('2026-12-18')), 'Fri 18 Dec 2026');
      expect(formatDay(null), '-');
    });
  });

  group('email confirmation', () {
    test('an account says whether the address is confirmed, or nothing when the server did not say', () {
      expect(Account.fromJson({'name': 'J', 'email': 'j@x.com', 'emailVerifiedAt': null}).emailVerified, isFalse);
      expect(Account.fromJson({'name': 'J', 'email': 'j@x.com', 'emailVerifiedAt': '2026-12-01T10:00:00Z'}).emailVerified, isTrue);
      expect(Account.fromJson({'name': 'J', 'email': 'j@x.com'}).emailVerified, isNull);
    });
  });

  group('trades screen data', () {
    test('reads the totals, the stocks traded and the page count', () {
      final p = TradePage.fromJson({
        'data': [],
        'total': 5,
        'totalPages': 1,
        'summary': {'count': 5, 'buys': 2, 'sells': 3, 'boughtKes': 45450.0, 'soldKes': 142116.5, 'feesKes': 1886.0, 'estimatedCount': 2},
        'tickers': ['kcb', 'SCOM'],
      });
      expect(p.summary.count, 5);
      expect(p.summary.sold, 142116.5);
      expect(p.summary.estimated, 2);
      expect(p.tickers, ['KCB', 'SCOM']);
    });

    test('an older server with no summary still gives an empty one', () {
      final p = TradePage.fromJson({'data': [], 'total': 0});
      expect(p.summary.count, 0);
      expect(p.tickers, isEmpty);
    });
  });

  group('market report correction', () {
    Map<String, dynamic> report({Object? correction}) => {'sessionYmd': '2026-11-26', 'label': 'Thu', 'headline': 'h', 'summary': 's', 'url': 'u', 'lessons': <Object>[], 'correction': ?correction};

    test('carries a correction when the report was put right', () {
      expect(MarketReport.fromJson(report(correction: ' We used Tuesday\'s prices. ')).correction, 'We used Tuesday\'s prices.');
    });

    test('has none when it is missing, null or blank', () {
      expect(MarketReport.fromJson(report()).correction, isNull);
      expect(MarketReport.fromJson(report(correction: null)).correction, isNull);
      expect(MarketReport.fromJson(report(correction: '   ')).correction, isNull);
    });
  });
}
