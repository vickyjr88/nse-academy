import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/json_cache.dart';
import '../models/store.dart';
import 'auth_repository.dart';

/// The ebook store, the member's library, paid lessons and the Stocks, Forex and Crypto hubs.
class StoreRepository {
  StoreRepository(this._api, this._cache, this._tokens);
  final ApiClient _api;
  final JsonCache _cache;
  final TokenStore _tokens;

  Uri _uri(String path) => Uri.parse('${AppConfig.apiBase}/$path');

  Future<Map<String, String>> _auth() async {
    final t = await _tokens.read();
    if (t == null) throw ApiException('Sign in to use this.', statusCode: 401);
    return {'Authorization': 'Bearer $t'};
  }

  Future<Cached<List<StoreBook>>> books() => _cache.load(key: 'store:books', ttl: const Duration(minutes: 15), fetch: () => _api.getJson(_uri('ebook/storefront')), parse: parseStore);

  Future<Cached<Map<String, Topic>>> topics() => _cache.load(key: 'topics', ttl: const Duration(hours: 6), fetch: () => _api.getJson(Uri.parse('${AppConfig.siteBase}/api/topics')), parse: parseTopics);

  /// Always asks the server, so a new purchase shows at once; the saved copy is only for when there is no network.
  Future<Shelf> shelf(String userId) async {
    final saved = await _cache.load(key: 'shelf:$userId', ttl: Duration.zero, fetch: () async => _api.getJson(_uri('ebook/status'), headers: await _auth()), parse: Shelf.fromJson);
    return saved.value;
  }

  /// A short-lived link to the file, which the phone's browser saves.
  Future<Uri> downloadLink(String bookId) async {
    final j = await _api.getJson(_uri('ebook/download/${Uri.encodeComponent(bookId)}'), headers: await _auth());
    final url = j is Map ? j['download_url'] as String? : null;
    if (url == null || url.isEmpty) throw ApiException('This ebook is not ready to download. Please try again.');
    return Uri.parse(url);
  }

  Future<MembersLesson> membersLesson(String lessonDocumentId) async {
    try {
      final j = await _api.getJson(_uri('ebook/course-lesson/${Uri.encodeComponent(lessonDocumentId)}'), headers: await _auth());
      return MembersLesson.open(j is Map ? j['body'] as String? : null);
    } on ApiException catch (e) {
      // 403 is "not bought" or "not on the plan"; 401 is "not signed in". Both show the preview and the way in.
      if (e.statusCode == 403 || e.statusCode == 401) return const MembersLesson.locked();
      rethrow;
    }
  }

  Future<PlayBookStatus> verifyPlayProduct(String purchaseToken, String playProductId) async {
    final j = await _api.postJson(_uri('ebook/play/verify'), {'purchaseToken': purchaseToken, 'playProductId': playProductId}, headers: await _auth());
    return PlayBookStatus.parse(j is Map ? j['status'] as String? : null);
  }
}
