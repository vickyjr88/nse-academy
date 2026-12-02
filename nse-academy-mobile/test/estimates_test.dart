import 'package:flutter_test/flutter_test.dart';
import 'package:nse_academy/data/models/member.dart';

void main() {
  group('trades found on a statement', () {
    Map<String, dynamic> trade({bool? estimated, String source = 'CDSC_IMPORT'}) => {
          'id': 't1', 'brokerId': 'b1', 'broker': {'name': 'Equity'}, 'ticker': 'scom', 'side': 'SELL', 'quantity': 1000,
          'pricePerShare': 30, 'feesKes': 300, 'totalKes': 29700, 'tradeDate': '2026-07-14T00:00:00.000Z', 'source': source,
          'priceEstimated': ?estimated,
        };

    test('carry the estimate flag from the API', () {
      expect(Trade.fromJson(trade(estimated: true)).priceEstimated, isTrue);
      expect(Trade.fromJson(trade(estimated: false)).priceEstimated, isFalse);
    });

    test('are not flagged when an older API does not send the field', () {
      expect(Trade.fromJson(trade()).priceEstimated, isFalse);
    });

    test('are still recognised as imported', () {
      expect(Trade.fromJson(trade(estimated: true)).imported, isTrue);
      expect(Trade.fromJson(trade(source: 'MANUAL', estimated: false)).imported, isFalse);
    });
  });

  group('realised gains with estimates', () {
    test('flag the total and the stocks that include an estimate', () {
      final g = RealizedGains.fromJson({
        'totalRealizedGainKes': 5300, 'includesEstimates': true, 'estimatedGainKes': 4800,
        'byTicker': [
          {'ticker': 'scom', 'realizedGainKes': 5300, 'proceedsKes': 30000, 'costBasisKes': 24700, 'tradeCount': 2, 'estimated': true},
          {'ticker': 'kcb', 'realizedGainKes': 120, 'proceedsKes': 1000, 'costBasisKes': 880, 'tradeCount': 1, 'estimated': false},
        ],
      });
      expect(g.includesEstimates, isTrue);
      expect(g.estimatedGain, 4800);
      expect(g.byTicker.map((r) => r.estimated), [true, false]);
    });

    test('say nothing is estimated when the API says nothing', () {
      final g = RealizedGains.fromJson({'totalRealizedGainKes': 100, 'byTicker': <Object>[]});
      expect(g.includesEstimates, isFalse);
      expect(g.estimatedGain, 0);
    });
  });

  group('statement import summary', () {
    test('reports holdings, zeroed holdings and the trades found', () {
      const r = StatementImportResult(holdings: 4, zeroed: 1, tradesRecorded: 3, tradesNotPriced: 1, otherMovements: 2, unreadable: 1);
      expect(r.summary, allOf(contains('Imported 4 holdings.'), contains('1 holding no longer on the statement set to zero.'), contains('3 trades found, with estimated prices'), contains('1 trade could not be priced'), contains('2 other movements'), contains('1 stock could not be read')));
    });

    test('stays short when nothing else happened', () {
      expect(const StatementImportResult(holdings: 1).summary, 'Imported 1 holding.');
      expect(const StatementImportResult(holdings: 0).summary, 'Statement imported.');
    });
  });
}
