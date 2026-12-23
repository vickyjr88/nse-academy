/**
 * Where a tap on an announcement can land: the Android app's screen and the website's page for the same place. The app
 * only opens routes it allows (lib/features/push/push_controller.dart, isAllowedPushRoute), so the admin picks from this
 * list instead of typing a route.
 */
export interface Destination {
  key: string;
  label: string;
  appRoute: string;
  webLink: string;
}

export const DESTINATIONS: Destination[] = [
  { key: 'home', label: 'Home', appRoute: '/home', webLink: '/dashboard' },
  { key: 'learn', label: 'Courses', appRoute: '/learn', webLink: '/dashboard/learn' },
  { key: 'stocks', label: 'Stocks', appRoute: '/stocks', webLink: '/dashboard/stocks' },
  { key: 'tools', label: 'Tools', appRoute: '/tools', webLink: '/dashboard' },
  { key: 'portfolio', label: 'Portfolio', appRoute: '/tools/portfolio', webLink: '/dashboard/journal' },
  { key: 'watchlist', label: 'Watchlist', appRoute: '/tools/watchlist', webLink: '/dashboard/watchlist' },
  { key: 'alerts', label: 'Price alerts', appRoute: '/tools/alerts', webLink: '/dashboard/alerts' },
  { key: 'research', label: 'Research', appRoute: '/tools/research', webLink: '/dashboard/research' },
  { key: 'advisers', label: 'Advisers', appRoute: '/advisers', webLink: '/dashboard/advisors' },
  { key: 'insights', label: 'Adviser insights', appRoute: '/advisers/insights', webLink: '/dashboard/insights' },
  { key: 'plans', label: 'Plans and upgrade', appRoute: '/profile/plan', webLink: '/dashboard/billing' },
  { key: 'store', label: 'Ebook store', appRoute: '/store', webLink: '/store' },
  { key: 'glossary', label: 'Glossary', appRoute: '/glossary', webLink: '/dashboard/glossary' },
];

export const DESTINATIONS_BY_KEY: Record<string, Destination> = Object.fromEntries(DESTINATIONS.map((d) => [d.key, d]));
