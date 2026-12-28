package dev.biggoanalytics.tangwong

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/** Whether this build has Firebase set up (a google-services.json was supplied when it was built). */
fun firebaseConfigured(context: Context) = FirebaseApp.getApps(context).isNotEmpty()

/** Android lets this app show notifications (the Android 13 permission and the app's own switch). */
fun notificationsAllowed(context: Context): Boolean =
    (Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) &&
        context.getSystemService(NotificationManager::class.java).areNotificationsEnabled()

class PushService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        val store = PushStore(this)
        if (!store.forgetting) store.token = token
    }

    override fun onMessageReceived(message: RemoteMessage) {
        // a signed-out device shows nothing, even if the old token still works
        if (PushStore(this).forgetting) return
        val notice = Notices.parse(message.data, Site(BuildConfig.HOST)) ?: return
        show(this, notice)
    }

    companion object {
        private const val CHANNEL = "house"
        private const val CALLS = "calls"

        fun show(context: Context, notice: Notice) {
            if (!notificationsAllowed(context)) return
            // answered on another device: stop ringing here
            if (notice.done) {
                context.getSystemService(NotificationManager::class.java).cancel(notice.tag, 0)
                return
            }
            // the app is on screen and shows the call itself
            if (notice.live && MainActivity.onScreen) return
            val manager = context.getSystemService(NotificationManager::class.java)
            val channel = if (notice.call) CALLS else CHANNEL
            manager.createNotificationChannel(
                if (notice.call) NotificationChannel(CALLS, "สายและการเรียก", NotificationManager.IMPORTANCE_HIGH)
                else NotificationChannel(CHANNEL, "การแจ้งเตือนจากบ้าน", NotificationManager.IMPORTANCE_DEFAULT)
            )
            val open = Intent(context, MainActivity::class.java)
                .putExtra(MainActivity.EXTRA_OPEN, notice.url)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            val tap = PendingIntent.getActivity(
                context, notice.tag.hashCode(), open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            )
            val built = NotificationCompat.Builder(context, channel)
                .setSmallIcon(R.drawable.ic_tangwong)
                .setContentTitle(notice.title)
                .setContentText(notice.body)
                .setAutoCancel(true)
                .setContentIntent(tap)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .apply {
                    if (notice.call) setCategory(NotificationCompat.CATEGORY_CALL).setPriority(NotificationCompat.PRIORITY_HIGH)
                }
                .build()
            // the same tag replaces the earlier notification of that conversation
            manager.notify(notice.tag, 0, built)
        }
    }
}
