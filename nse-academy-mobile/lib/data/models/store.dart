import 'article.dart';
import 'course.dart';

String? _text(dynamic v) => v is String && v.trim().isNotEmpty ? v.trim() : null;

List<Map<String, dynamic>> _maps(dynamic v) => v is List ? [for (final e in v.whereType<Map>()) e.cast<String, dynamic>()] : const [];

/// One ebook on sale. A book linked to a course is an add-on: buying it opens the course as well as the file.
class StoreBook {
  const StoreBook({required this.id, required this.title, required this.description, required this.priceKes, this.coverUrl, this.courseDocumentId, this.playProductId, this.includedIn = const []});
  final String id;
  final String title;
  final String description;
  final int priceKes;
  final String? coverUrl;
  final String? courseDocumentId;

  /// The Google Play one-time product that sells it in the app. Null until one is set up.
  final String? playProductId;

  /// Plans whose members get it at no extra cost.
  final List<Tier> includedIn;

  bool get isCourse => courseDocumentId != null;
  bool includedFor(Tier tier) => includedIn.contains(tier);

  factory StoreBook.fromJson(Map<String, dynamic> j) => StoreBook(
        id: '${j['id']}',
        title: _text(j['name']) ?? 'Ebook',
        description: _text(j['description']) ?? '',
        priceKes: (j['price'] as num?)?.round() ?? 0,
        coverUrl: absoluteCmsUrl(_text(j['thumbnail'])),
        courseDocumentId: _text(j['course_id']),
        playProductId: _text(j['play_product_id']),
        includedIn: [for (final t in (j['included_in'] as List? ?? const [])) if (Tier.parse('$t') != Tier.free) Tier.parse('$t')],
      );
}

List<StoreBook> parseStore(dynamic json) => _maps((json as Map)['products']).map(StoreBook.fromJson).toList();

/// A book the member can read: bought here or on the website, or included in their plan.
class OwnedBook {
  const OwnedBook({required this.id, required this.title, this.coverUrl, this.courseDocumentId});
  final String id;
  final String title;
  final String? coverUrl;
  final String? courseDocumentId;

  factory OwnedBook.fromJson(Map<String, dynamic> j) => OwnedBook(id: '${j['id']}', title: _text(j['name']) ?? 'Ebook', coverUrl: absoluteCmsUrl(_text(j['thumbnail'])), courseDocumentId: _text(j['course_id']));
}

/// What the member holds. Empty when signed out.
class Shelf {
  const Shelf([this.books = const []]);
  final List<OwnedBook> books;

  bool owns(String bookId) => books.any((b) => b.id == bookId);
  bool ownsCourse(String? courseDocumentId) => courseDocumentId != null && books.any((b) => b.courseDocumentId == courseDocumentId);

  factory Shelf.fromJson(dynamic json) => Shelf(_maps((json as Map)['library']).map(OwnedBook.fromJson).toList());
}

/// The full text of a paid lesson (premium, or part of an add-on), or the news that this member may not read it.
class MembersLesson {
  const MembersLesson.open(this.body) : locked = false;
  const MembersLesson.locked()
      : body = null,
        locked = true;
  final String? body;
  final bool locked;
}

/// What the server made of a Google Play purchase of an ebook. Only [owned] is reported back to Play as delivered.
enum PlayBookStatus {
  owned,
  pending,
  duplicate,
  cancelled;

  static PlayBookStatus parse(String? s) => values.firstWhere((v) => v.name == s, orElse: () => PlayBookStatus.pending);
}

class TopicFact {
  const TopicFact(this.text, this.sourceLabel, this.sourceUrl);
  final String text;
  final String sourceLabel;
  final String sourceUrl;
}

class TopicLink {
  const TopicLink(this.title, this.text, this.href);
  final String title;
  final String text;

  /// The website's path for it; the app maps the ones it has a screen for.
  final String href;
}

/// One of the Stocks, Forex and Crypto hubs, as the website publishes it.
class Topic {
  const Topic({required this.slug, required this.category, required this.heading, required this.guidesHeading, required this.question, required this.answer, this.facts = const [], this.faqs = const [], this.tools = const [], this.ebookMatch = '', this.checkedOn = ''});
  final String slug;
  final String category;
  final String heading;
  final String guidesHeading;
  final String question;
  final String answer;
  final List<TopicFact> facts;
  final List<({String q, String a})> faqs;
  final List<TopicLink> tools;

  /// A pattern that picks this topic's guide out of the ebook catalogue.
  final String ebookMatch;

  /// When the facts were last checked, e.g. "11 December 2026".
  final String checkedOn;

  StoreBook? guideIn(List<StoreBook> books) {
    if (ebookMatch.isEmpty) return null;
    final pattern = RegExp(ebookMatch, caseSensitive: false);
    return books.where((b) => pattern.hasMatch(b.title)).firstOrNull;
  }

  /// What the screen shows when the website cannot be reached: the heading, so guides and courses still work.
  static Topic fallback(String slug) => switch (slug) {
        'forex' => const Topic(slug: 'forex', category: 'Forex', heading: 'Forex trading in Kenya', guidesHeading: 'Forex guides and articles', question: '', answer: '', ebookMatch: 'forex'),
        'crypto' => const Topic(slug: 'crypto', category: 'Crypto', heading: 'Crypto in Kenya', guidesHeading: 'Crypto guides and articles', question: '', answer: '', ebookMatch: 'crypto'),
        _ => const Topic(slug: 'stocks', category: 'Investor Education', heading: 'Shares and the NSE', guidesHeading: 'Stock investing and trading guides', question: '', answer: '', ebookMatch: r'complete\s+investor'),
      };

  factory Topic.fromJson(Map<String, dynamic> j, {String checkedOn = ''}) => Topic(
        slug: '${j['slug']}',
        category: '${j['category']}',
        heading: '${j['heading']}',
        guidesHeading: '${j['guidesHeading']}',
        question: '${j['question']}',
        answer: '${j['answer']}',
        facts: [for (final f in _maps(j['facts'])) TopicFact('${f['text']}', '${(f['source'] as Map?)?['label'] ?? ''}', '${(f['source'] as Map?)?['url'] ?? ''}')],
        faqs: [for (final f in _maps(j['faqs'])) (q: '${f['q']}', a: '${f['a']}')],
        tools: [for (final t in _maps(j['tools'])) TopicLink('${t['title']}', '${t['text']}', '${t['href']}')],
        ebookMatch: _text(j['ebookMatch']) ?? '',
        checkedOn: checkedOn,
      );
}

Map<String, Topic> parseTopics(dynamic json) {
  final m = (json as Map).cast<String, dynamic>();
  final checked = _text(m['checkedOnLabel']) ?? '';
  return {for (final t in _maps(m['topics']).map((e) => Topic.fromJson(e, checkedOn: checked))) t.slug: t};
}
