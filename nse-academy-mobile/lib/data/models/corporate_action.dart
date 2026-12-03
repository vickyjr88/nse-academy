/// One company announcement on the dividend calendar: a dividend, bonus issue, rights issue or split, with the day the
/// register closes (the last chance to own the shares for it) and the day it is paid.
class CorporateAction {
  const CorporateAction({required this.id, required this.ticker, required this.kind, required this.headline, this.amount, this.announcedOn, this.booksCloseOn, this.paymentOn, this.sourceUrl});
  final String id;
  final String ticker;
  final String kind;
  final String headline;
  /// Per share, in Kenya shillings.
  final double? amount;
  final DateTime? announcedOn;
  final DateTime? booksCloseOn;
  final DateTime? paymentOn;
  final String? sourceUrl;

  String get kindLabel => const {'DIVIDEND': 'Dividend', 'BONUS': 'Bonus issue', 'RIGHTS': 'Rights issue', 'SPLIT': 'Share split'}[kind] ?? 'Announcement';

  /// Whole days from [today] to the register closing, or null when there is no such date or it has passed.
  int? daysToRegisterClose(DateTime today) {
    final d = booksCloseOn;
    if (d == null) return null;
    final n = DateTime.utc(d.year, d.month, d.day).difference(DateTime.utc(today.year, today.month, today.day)).inDays;
    return n < 0 ? null : n;
  }

  factory CorporateAction.fromJson(Map<String, dynamic> m) {
    DateTime? day(dynamic v) => v is String ? DateTime.tryParse(v) : null;
    return CorporateAction(
      id: '${m['id'] ?? ''}',
      ticker: (m['ticker'] as String? ?? '').toUpperCase(),
      kind: m['kind'] as String? ?? 'OTHER',
      headline: m['headline'] as String? ?? '',
      amount: (m['amountKes'] as num?)?.toDouble(),
      announcedOn: day(m['announcedOn']),
      booksCloseOn: day(m['booksCloseOn']),
      paymentOn: day(m['paymentOn']),
      sourceUrl: m['sourceUrl'] as String?,
    );
  }
}

List<CorporateAction> parseActions(dynamic json) => (json is List ? json : const [])
    .whereType<Map>()
    .map((m) => CorporateAction.fromJson(m.cast<String, dynamic>()))
    .where((a) => a.ticker.isNotEmpty)
    .toList();

class DividendCalendar {
  const DividendCalendar({required this.today, required this.upcoming, required this.recent});
  /// The server's date in Nairobi, so "in 3 days" agrees with the website.
  final DateTime today;
  final List<CorporateAction> upcoming;
  final List<CorporateAction> recent;

  factory DividendCalendar.fromJson(dynamic json) {
    final m = json is Map ? json : const {};
    return DividendCalendar(today: DateTime.tryParse(m['today'] as String? ?? '') ?? DateTime.now(), upcoming: parseActions(m['upcoming']), recent: parseActions(m['recent']));
  }
}
