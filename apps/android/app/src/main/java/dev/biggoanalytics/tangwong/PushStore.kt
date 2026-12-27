package dev.biggoanalytics.tangwong

import android.content.Context

/** This device's token and whether the first-launch permission question was asked. Private to the app. */
class PushStore(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("push", Context.MODE_PRIVATE)

    var token: String?
        get() = prefs.getString("token", null)?.takeIf(FcmToken::valid)
        set(value) { prefs.edit().apply { if (FcmToken.valid(value)) putString("token", value) else remove("token") }.apply() }

    /** Signing out asked for the token to be deleted and that has not succeeded yet: no notifications until it has. */
    var forgetting: Boolean
        get() = prefs.getBoolean("forgetting", false)
        set(value) { prefs.edit().putBoolean("forgetting", value).apply() }

    /** Asked once, on the first page load. A refusal is never asked again. */
    var asked: Boolean
        get() = prefs.getBoolean("asked", false)
        set(value) { prefs.edit().putBoolean("asked", value).apply() }
}
