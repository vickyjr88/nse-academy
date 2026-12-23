import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';

/// Starts Firebase once for push and analytics. False where it cannot run: not Android, or the app was built without
/// android/app/google-services.json (then push and analytics are simply off and the rest of the app works as before).
class FirebaseSetup {
  static Future<bool>? _ready;

  static Future<bool> ensure() => _ready ??= _init();

  static Future<bool> _init() async {
    if (!Platform.isAndroid) return false;
    try {
      if (Firebase.apps.isEmpty) await Firebase.initializeApp(); // reads google-services.json
      return true;
    } catch (_) {
      return false;
    }
  }
}
