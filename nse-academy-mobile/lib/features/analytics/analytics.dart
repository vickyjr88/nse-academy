import 'package:firebase_analytics/firebase_analytics.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/firebase_setup.dart';
import '../../state/providers.dart';

/// App analytics behind a seam, so screens and tests never touch Firebase directly. Events carry what was done (a lesson
/// finished, a plan bought), never names, emails or what a member typed.
abstract class Analytics {
  Future<void> screen(String name);
  Future<void> event(String name, [Map<String, Object> params = const {}]);
  Future<void> setUser(String? id, {String? tier});
  Future<void> setEnabled(bool on);
}

class NoAnalytics implements Analytics {
  const NoAnalytics();
  @override
  Future<void> screen(String name) async {}
  @override
  Future<void> event(String name, [Map<String, Object> params = const {}]) async {}
  @override
  Future<void> setUser(String? id, {String? tier}) async {}
  @override
  Future<void> setEnabled(bool on) async {}
}

/// Google Analytics for Firebase. Every call is a quiet no-op when Firebase is not in the build.
class FirebaseAppAnalytics implements Analytics {
  Future<FirebaseAnalytics?> _fa() async => await FirebaseSetup.ensure() ? FirebaseAnalytics.instance : null;

  Future<void> _quiet(Future<void> Function(FirebaseAnalytics fa) f) async {
    try {
      final fa = await _fa();
      if (fa != null) await f(fa);
    } catch (_) {}
  }

  @override
  Future<void> screen(String name) => _quiet((fa) => fa.logScreenView(screenName: name, screenClass: name));

  @override
  Future<void> event(String name, [Map<String, Object> params = const {}]) => _quiet((fa) => fa.logEvent(name: name, parameters: params.isEmpty ? null : params));

  @override
  Future<void> setUser(String? id, {String? tier}) => _quiet((fa) async {
        await fa.setUserId(id: id);
        await fa.setUserProperty(name: 'plan', value: tier);
      });

  @override
  Future<void> setEnabled(bool on) => _quiet((fa) => fa.setAnalyticsCollectionEnabled(on));
}

final analyticsProvider = Provider<Analytics>((ref) => FirebaseAppAnalytics());

const _prefKey = 'analytics.enabled';

/// The member's "Share app usage" switch (My account). On unless they turn it off.
class AnalyticsConsent extends Notifier<bool> {
  @override
  bool build() {
    final on = ref.read(sharedPrefsProvider).getBool(_prefKey) ?? true;
    Future.microtask(() => ref.read(analyticsProvider).setEnabled(on));
    // Keeps the member's id and plan on the analytics side in step with who is signed in.
    ref.listen(authProvider, (prev, next) {
      final s = next.value?.session;
      ref.read(analyticsProvider).setUser(s?.user.id, tier: s?.tier.name);
    }, fireImmediately: true);
    return on;
  }

  Future<void> set(bool on) async {
    await ref.read(sharedPrefsProvider).setBool(_prefKey, on);
    await ref.read(analyticsProvider).setEnabled(on);
    state = on;
  }
}

final analyticsConsentProvider = NotifierProvider<AnalyticsConsent, bool>(AnalyticsConsent.new);

/// The screen to record for a location: the route pattern (/lesson/:courseId/:lessonId), never the ids in it.
String? screenNameFor(String? fullPath) => (fullPath == null || fullPath.isEmpty) ? null : fullPath;
