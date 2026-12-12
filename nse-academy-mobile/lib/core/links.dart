import 'config.dart';

/// Where a link written for the website leads. [route] is a screen in the app; [url] is a page to open in the browser.
/// Both null means the link is ignored.
typedef LinkTarget = ({String? route, Uri? url});

const _pages = {
  'stocks': '/hub/stocks',
  'forex': '/hub/forex',
  'crypto': '/hub/crypto',
  'ebooks': '/store',
  'store': '/store',
  // Prices and plans are bought through Google Play, never by sending someone to the website's pricing page.
  'pricing': '/profile/plan',
  'glossary': '/glossary',
  'dividends': '/tools/dividends',
  'brokers-compare': '/tools/brokers',
  'calculators': '/tools/calculators',
  'investor-profiler': '/tools/profiler',
  'model-portfolios': '/tools/models',
  'research': '/tools/research',
  'advisors': '/advisers',
};

/// Articles link to other pages of the website, often by path alone. Those with a screen here open in the app.
LinkTarget linkTarget(String? href) {
  const nothing = (route: null, url: null);
  final raw = href == null ? null : Uri.tryParse(href.trim());
  if (raw == null) return nothing;
  final site = Uri.parse(AppConfig.siteBase);
  final uri = raw.hasScheme ? raw : (raw.path.startsWith('/') ? site.resolveUri(raw) : null);
  if (uri == null || (uri.scheme != 'http' && uri.scheme != 'https')) return nothing;
  final ours = uri.host == site.host || uri.host == 'nseacademy.co.ke' || uri.host == 'www.nseacademy.co.ke';
  if (!ours) return (route: null, url: uri);

  final parts = uri.pathSegments.where((s) => s.isNotEmpty).toList();
  if (parts.isEmpty) return (route: '/home', url: null);
  String? route;
  if (parts.length == 1) {
    route = _pages[parts[0]];
  } else if (parts.length == 2 && parts[0] == 'blog' && parts[1] != 'rss.xml') {
    route = '/article/${parts[1]}';
  } else if (parts.length == 2 && parts[0] == 'companies') {
    route = '/stock/${parts[1].toUpperCase()}';
  } else if (parts[0] == 'ebooks' || parts[0] == 'store') {
    route = parts.length == 3 && parts[1] == 'buy' ? '/store/${parts[2]}' : '/store';
  }
  return route != null ? (route: route, url: null) : (route: null, url: uri);
}
