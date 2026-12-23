package net.vitaldigitalmedia.nse_academy

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createNotificationChannel()
    }

    // The channel every push from the API names (android.notification.channel_id = "nse_updates", see the API's
    // src/push/push.service.ts). Members can turn it off on its own in Android's settings for the app.
    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        val channel = NotificationChannel(CHANNEL_ID, "Updates and alerts", NotificationManager.IMPORTANCE_HIGH).apply {
            description = "Price alerts, adviser replies, Portfolio Watch and news from NSE Academy"
        }
        manager.createNotificationChannel(channel)
    }

    companion object {
        const val CHANNEL_ID = "nse_updates"
    }
}
