package dev.biggoanalytics.tangwong

/** A Firebase (FCM) registration token has this shape. Nothing else is stored, sent to the page or sent to a house. */
object FcmToken {
    private val shape = Regex("[A-Za-z0-9_:-]{60,400}")
    fun valid(token: String?) = token != null && shape.matches(token)
}

/** What the page may know about notifications on this device, as one JSON message. Built by hand: nothing to escape. */
object PushState {
    fun json(configured: Boolean, allowed: Boolean, token: String?): String =
        """{"configured":$configured,"allowed":$allowed,"token":"${token?.takeIf(FcmToken::valid) ?: ""}"}"""
}

/** One notification to show: only the house name, a generic line and where a tap goes. */
/** [call]: someone is waiting for an answer. [live]: the open app already shows it. [done]: answered elsewhere. */
data class Notice(val title: String, val body: String, val tag: String, val url: String, val call: Boolean = false, val live: Boolean = false, val done: Boolean = false)

object Notices {
    private val tagShape = Regex("[A-Za-z0-9_:.-]{1,120}")
    private val control = Regex("\\p{Cntrl}+")

    /** From the data of an FCM message. Anything that does not look right is dropped; a tap only opens this site's pages. */
    fun parse(data: Map<String, String>, site: Site): Notice? {
        val title = data["title"]?.replace(control, " ")?.trim()?.take(60)?.takeIf { it.isNotEmpty() } ?: return null
        val body = data["body"]?.replace(control, " ")?.trim()?.take(160)?.takeIf { it.isNotEmpty() } ?: return null
        val tag = data["tag"]?.takeIf { tagShape.matches(it) } ?: "house"
        val url = data["url"]?.takeIf { it.length <= 200 && it.startsWith("/") && !it.startsWith("//") }
            ?.let { site.origin + it }?.takeIf(site::notice) ?: site.home
        return Notice(title, body, tag, url, call = data["call"] == "1", live = data["live"] == "1", done = data["done"] == "1")
    }
}
