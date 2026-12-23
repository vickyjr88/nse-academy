import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../core/format.dart';
import '../../core/theme.dart';
import '../../data/models/member.dart';
import '../../state/providers.dart';
import '../../widgets/common.dart';
import '../../widgets/member_widgets.dart';
import 'push_controller.dart';

/// The app's screen for a website page a notification points to, or null when there is no matching screen. Website
/// links carry tracking parameters and sometimes the full address, so only the path is read.
String? appRouteForLink(String? link, {String type = ''}) {
  if (link == null || link.isEmpty) {
    return switch (type) {
      'PRICE_ALERT' => '/tools/alerts',
      'PORTFOLIO_WATCH' => '/tools/portfolio',
      'ADVISOR_QUERY' || 'ADVISOR_QUERY_ANSWERED' => '/advisers/questions',
      'ADVISOR_INSIGHT' => '/advisers/insights',
      _ => null,
    };
  }
  final path = (Uri.tryParse(link)?.path ?? '').replaceAll(RegExp(r'/+$'), '');
  const exact = {
    '/dashboard': '/home',
    '/dashboard/learn': '/learn',
    '/dashboard/stocks': '/stocks',
    '/dashboard/journal': '/tools/portfolio',
    '/dashboard/watchlist': '/tools/watchlist',
    '/dashboard/alerts': '/tools/alerts',
    '/dashboard/research': '/tools/research',
    '/dashboard/advisors': '/advisers',
    '/dashboard/insights': '/advisers/insights',
    '/dashboard/billing': '/profile/plan',
    '/dashboard/glossary': '/glossary',
    '/investor-profiler': '/tools/profiler',
    '/store': '/store',
  };
  final hit = exact[path];
  if (hit != null) return hit;
  if (path.startsWith('/dashboard/learn')) return '/learn';
  if (path.startsWith('/dashboard/billing')) return '/profile/plan';
  if (path.startsWith('/dashboard/alerts')) return '/tools/alerts';
  if (path.startsWith('/dashboard/journal')) return '/tools/portfolio';
  return null;
}

/// Every notification the member has: announcements, price alerts, adviser replies and Portfolio Watch notes.
class NotificationInbox extends ConsumerWidget {
  const NotificationInbox({super.key, this.emptyBody = 'News from NSE Academy, alerts and adviser replies land here.'});
  final String emptyBody;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    void refresh() {
      ref.invalidate(notificationsProvider);
      ref.invalidate(unreadProvider);
    }

    return MemberAsync<List<AppNotification>>(
      value: ref.watch(notificationsProvider),
      onRetry: refresh,
      builder: (items) {
        if (items.isEmpty) return SingleChildScrollView(child: EmptyState(icon: Icons.inbox_rounded, title: 'Your inbox is empty', body: emptyBody));
        final unread = items.where((n) => !n.read).length;
        return RefreshIndicator(
          onRefresh: () async => refresh(),
          child: ListView(padding: const EdgeInsets.fromLTRB(Gap.screen, 4, Gap.screen, 32), children: [
            if (unread > 0)
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () async {
                    final ok = await runAction(context, () => ref.read(memberRepositoryProvider).markAllRead());
                    if (ok) refresh();
                  },
                  child: Text('Mark all $unread as read'),
                ),
              ),
            for (final n in items)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Tappable(
                  onTap: () async {
                    if (!n.read) {
                      final ok = await runAction(context, () => ref.read(memberRepositoryProvider).markRead(n.id));
                      if (ok) refresh();
                    }
                    final route = appRouteForLink(n.link, type: n.type);
                    if (route == null || !isAllowedPushRoute(route) || !context.mounted) return;
                    pushTabs.contains(route) ? context.go(route) : context.push(route);
                  },
                  child: SurfaceCard(
                    color: n.read ? null : c.primarySurface,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        if (!n.read) Container(width: 8, height: 8, margin: const EdgeInsets.only(right: 8), decoration: BoxDecoration(color: c.primary, shape: BoxShape.circle)),
                        Expanded(child: Text(n.title, style: AppText.bodySmall(c.textPrimary).copyWith(fontWeight: FontWeight.w700))),
                        Text(formatShortDate(n.at), style: AppText.caption(c.textMuted)),
                      ]),
                      if (n.body.isNotEmpty) ...[const SizedBox(height: 4), Text(n.body, style: AppText.bodySmall(c.textSecondary))],
                    ]),
                  ),
                ),
              ),
          ]),
        );
      },
    );
  }
}

/// The inbox on its own screen, opened from the bell on Home.
class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final signedIn = ref.watch(authProvider).value?.signedIn ?? false;
    return Scaffold(
      appBar: AppBar(title: Text('Notifications', style: AppText.h3(c.textPrimary))),
      body: signedIn
          ? const NotificationInbox()
          : SingleChildScrollView(
              child: EmptyState(
                icon: Icons.notifications_none_rounded,
                title: 'Sign in to see your notifications',
                body: 'News from NSE Academy, alerts and adviser replies are kept here for your account.',
                action: FilledButton(onPressed: () => context.push('/signin'), child: const Text('Sign in')),
              ),
            ),
    );
  }
}

/// The bell on Home, with the number of unread notifications.
class NotificationBell extends ConsumerWidget {
  const NotificationBell({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!(ref.watch(authProvider).value?.signedIn ?? false)) return const SizedBox.shrink();
    final unread = ref.watch(unreadProvider).value ?? 0;
    return IconButton(
      tooltip: unread > 0 ? 'Notifications, $unread unread' : 'Notifications',
      onPressed: () => context.push('/notifications'),
      icon: Badge(isLabelVisible: unread > 0, label: Text(unread > 9 ? '9+' : '$unread'), child: const Icon(Icons.notifications_none_rounded)),
    );
  }
}
