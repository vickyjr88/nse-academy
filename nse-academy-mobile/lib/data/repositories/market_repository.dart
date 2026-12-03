import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/json_cache.dart';
import '../models/corporate_action.dart';
import '../models/market_report.dart';
import '../models/stock.dart';

/// Prices and the daily market report from the NSE Academy API. Prices are delayed, never live.
class MarketRepository {
  MarketRepository(this._api, this._cache);
  final ApiClient _api;
  final JsonCache _cache;

  Uri _uri(String path, [Map<String, String>? q]) => Uri.parse('${AppConfig.apiBase}/$path').replace(queryParameters: q);

  Future<Cached<List<Quote>>> quotes({bool forceRefresh = false}) => _cache.load(
        key: 'quotes',
        ttl: const Duration(minutes: 5),
        forceRefresh: forceRefresh,
        fetch: () => _api.getJson(_uri('public/market-data')),
        parse: parseQuotes,
      );

  /// Every code the feed carries, priced or not, so a company with no price today still has a page.
  Future<Cached<List<ListedCode>>> listed({bool forceRefresh = false}) => _cache.load(
        key: 'listed',
        ttl: const Duration(minutes: 30),
        forceRefresh: forceRefresh,
        fetch: () => _api.getJson(_uri('public/market-data/listed')),
        parse: parseListed,
      );

  /// One counter's currency and whether its price is live: the list endpoint has neither.
  Future<Cached<QuoteStatus>> quoteStatus(String ticker, {bool forceRefresh = false}) => _cache.load(
        key: 'quote:${ticker.toUpperCase()}',
        ttl: const Duration(minutes: 5),
        forceRefresh: forceRefresh,
        fetch: () => _api.getJson(_uri('public/market-data/${Uri.encodeComponent(ticker.toUpperCase())}')),
        parse: (j) => QuoteStatus.fromJson((j as Map).cast<String, dynamic>()),
      );

  /// Upcoming and recent dividends and other company announcements.
  Future<Cached<DividendCalendar>> dividendCalendar({bool forceRefresh = false}) => _cache.load(
        key: 'calendar',
        ttl: const Duration(minutes: 30),
        forceRefresh: forceRefresh,
        fetch: () => _api.getJson(_uri('public/corporate-actions')),
        parse: DividendCalendar.fromJson,
      );

  /// One company's announcements over the last two years, newest first.
  Future<Cached<List<CorporateAction>>> actionsFor(String ticker, {bool forceRefresh = false}) => _cache.load(
        key: 'actions:${ticker.toUpperCase()}',
        ttl: const Duration(minutes: 30),
        forceRefresh: forceRefresh,
        fetch: () => _api.getJson(_uri('public/corporate-actions/${Uri.encodeComponent(ticker.toUpperCase())}')),
        parse: parseActions,
      );

  Future<Cached<List<PricePoint>>> history(String ticker, {int days = 365, bool forceRefresh = false}) => _cache.load(
        key: 'history:${ticker.toUpperCase()}:$days',
        ttl: const Duration(minutes: 30),
        forceRefresh: forceRefresh,
        fetch: () => _api.getJson(_uri('public/market-data/${Uri.encodeComponent(ticker.toUpperCase())}/history', {'days': '$days'})),
        parse: parseHistory,
      );

  Future<Cached<MarketReport>> latestReport({bool forceRefresh = false}) => _cache.load(
        key: 'report:latest',
        ttl: const Duration(minutes: 30),
        forceRefresh: forceRefresh,
        fetch: () => _api.getJson(_uri('public/market-reports/latest')),
        parse: MarketReport.fromJson,
      );

  Future<void> refresh() async {
    await _cache.expire('quotes');
    await _cache.expire('listed');
    await _cache.expire('quote');
    await _cache.expire('calendar');
    await _cache.expire('history');
    await _cache.expire('report');
  }
}
