import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_messaging/firebase_messaging.dart';

import '../../core/firebase_setup.dart';

/// A notification the member tapped: the in-app route it opens, and the announcement it belongs to, if any.
class PushTap {
  const PushTap(this.route, {this.campaignId, this.type});
  final String route;
  final String? campaignId;
  final String? type;
}

/// A notification that arrived while the app was open (Android shows nothing by itself then).
class PushArrival {
  const PushArrival({required this.title, required this.body, required this.route, this.campaignId});
  final String title;
  final String body;
  final String route;
  final String? campaignId;
}

/// Push notifications behind a seam, so the rest of the app (and its tests) never touch Firebase directly.
abstract class PushGateway {
  /// False where push cannot work: not Android, or the Firebase config file was not built into the app.
  Future<bool> get supported;

  /// Asks Android's notification permission. True if the member allowed it.
  Future<bool> requestPermission();
  Future<String?> token();
  Future<void> forgetToken();
  Stream<String> get tokenRefreshed;

  /// A notification the member tapped while the app was in the background.
  Stream<PushTap> get tapped;

  /// The notification that launched the app from closed, if any.
  Future<PushTap?> launchedFrom();

  /// A notification arrived while the app was open.
  Stream<PushArrival> get arrived;
}

class NoPush implements PushGateway {
  const NoPush();
  @override
  Future<bool> get supported async => false;
  @override
  Future<bool> requestPermission() async => false;
  @override
  Future<String?> token() async => null;
  @override
  Future<void> forgetToken() async {}
  @override
  Stream<String> get tokenRefreshed => const Stream.empty();
  @override
  Stream<PushTap> get tapped => const Stream.empty();
  @override
  Future<PushTap?> launchedFrom() async => null;
  @override
  Stream<PushArrival> get arrived => const Stream.empty();
}

// The classic registration token is what the server sends to (FCM HTTP v1 `message.token`). firebase_messaging 17 marks
// these calls deprecated in favour of installation-ID registration, which the server does not use, so they are kept on
// purpose until the server side moves too.
// ignore_for_file: deprecated_member_use

class FirebasePushGateway implements PushGateway {
  FirebaseMessaging? _m;
  bool _tried = false;

  static bool get platformSupported => Platform.isAndroid;

  Future<FirebaseMessaging?> _messaging() async {
    if (_tried) return _m;
    _tried = true;
    _m = await FirebaseSetup.ensure() ? FirebaseMessaging.instance : null;
    return _m;
  }

  @override
  Future<bool> get supported async => platformSupported && await _messaging() != null;

  @override
  Future<bool> requestPermission() async {
    final m = await _messaging();
    if (m == null) return false;
    final s = await m.requestPermission();
    return s.authorizationStatus == AuthorizationStatus.authorized || s.authorizationStatus == AuthorizationStatus.provisional;
  }

  @override
  Future<String?> token() async => (await _messaging())?.getToken();

  @override
  Future<void> forgetToken() async => (await _messaging())?.deleteToken();

  @override
  Stream<String> get tokenRefreshed async* {
    final m = await _messaging();
    if (m != null) yield* m.onTokenRefresh;
  }

  static PushTap _tap(RemoteMessage msg) => PushTap('${msg.data['route'] ?? ''}', campaignId: msg.data['campaignId'] as String?, type: msg.data['type'] as String?);

  @override
  Stream<PushTap> get tapped async* {
    if (await _messaging() == null) return;
    yield* FirebaseMessaging.onMessageOpenedApp.map(_tap);
  }

  @override
  Future<PushTap?> launchedFrom() async {
    final m = await _messaging();
    final msg = await m?.getInitialMessage();
    return msg == null ? null : _tap(msg);
  }

  @override
  Stream<PushArrival> get arrived async* {
    if (await _messaging() == null) return;
    yield* FirebaseMessaging.onMessage.map((msg) => PushArrival(
          title: msg.notification?.title ?? '',
          body: msg.notification?.body ?? '',
          route: '${msg.data['route'] ?? ''}',
          campaignId: msg.data['campaignId'] as String?,
        ));
  }
}
