/// A stock the member follows, with its latest delayed price. `price` and `changePct` are null when the stock has no
/// price today.
class WatchEntry {
  const WatchEntry({required this.ticker, required this.name, this.price, this.changePct});
  final String ticker;
  final String name;
  final double? price;
  final double? changePct;

  factory WatchEntry.fromJson(Map<String, dynamic> m) => WatchEntry(
        ticker: (m['ticker'] as String? ?? '').toUpperCase(),
        name: m['name'] as String? ?? '',
        price: (m['price'] as num?)?.toDouble(),
        changePct: (m['changePct'] as num?)?.toDouble(),
      );
}

List<WatchEntry> parseWatchlist(dynamic json) => (json is List ? json : const [])
    .whereType<Map>()
    .map((m) => WatchEntry.fromJson(m.cast<String, dynamic>()))
    .where((e) => e.ticker.isNotEmpty)
    .toList();

/// A heavily traded stock offered to a member who follows nothing yet.
class WatchSuggestion {
  const WatchSuggestion({required this.ticker, required this.name});
  final String ticker;
  final String name;
}

List<WatchSuggestion> parseSuggestions(dynamic json) => (json is List ? json : const [])
    .whereType<Map>()
    .map((m) => WatchSuggestion(ticker: (m['ticker'] as String? ?? '').toUpperCase(), name: m['name'] as String? ?? ''))
    .where((s) => s.ticker.isNotEmpty)
    .toList();
