package dev.biggoanalytics.tangwong

import java.net.URI
import java.net.URLDecoder

/** Only this build's HTTPS origin can open pages, receive a session or ask for devices. */
class Site(host: String) {
    val origin = "https://$host"
    val home = "$origin/"
    private val housePath = Regex("/h/[a-z0-9]{10}/?")
    private val pages = Regex("/(?:privacy/?|pricing/?|updates/?)?")
    private val deepLink = Regex("invite=[0-9]{9,11}\\.[A-Za-z0-9_-]{43}|task=[0-9]{1,12}\\.[0-9]{1,12}|meet=(?:meet|rm[1-9][0-9]{0,14})|table=[a-z]{2,8}-[1-9][0-9]{0,3}|event=[1-9][0-9]{0,15}|visit=[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|m=(?:c[0-9]{1,9}|d[A-Za-z0-9_]{1,64}-[A-Za-z0-9_]{1,64})-[0-9]{1,12}")
    private val start = Regex("/api/auth/(line|google|facebook|discord|microsoft|github)/start")

    private fun owned(raw: String?): URI? {
        if (raw == null || raw.length > 2048 || !raw.startsWith(home)) return null
        return runCatching { URI(raw) }.getOrNull()?.takeIf { it.rawAuthority == origin.removePrefix("https://") }
    }

    fun page(url: String?) = owned(url)?.rawPath?.let { pages.matches(it) || housePath.matches(it) } == true
    fun house(url: String?) = owned(url)?.rawPath?.let(housePath::matches) == true
    fun link(input: String): String? {
        val url = input.trim()
        val uri = owned(url) ?: return null
        if (url.length > 256 || !house(url) || uri.rawFragment != null) return null
        return url.takeIf { uri.rawQuery?.let(deepLink::matches) != false }
    }

    /** Where a tapped notification may go: a house page, optionally one room (`ch`) or note, nothing else. */
    fun notice(url: String?): Boolean {
        val uri = owned(url) ?: return false
        if (url!!.length > 120 || !house(url) || uri.rawFragment != null) return false
        return uri.rawQuery?.let { Regex("(?:ch=[0-9]{1,9}|note=[0-9]{1,12})").matches(it) } != false
    }

    fun capture(frame: String, page: String?) = (frame == origin || frame == home) && house(page)

    fun attachment(raw: String) = owned(raw)?.let {
        it.rawPath.matches(Regex("/api/houses/[a-z0-9]{10}/files/f[A-Za-z0-9]{15}")) &&
            it.rawQuery == null && it.rawFragment == null
    } == true

    fun destination(next: String): String? {
        if (next.length > 200 || !next.startsWith('/') || next.contains('#') || next.contains('\\')) return null
        return (origin + next).takeIf { page(it) && (house(it) || owned(it)?.rawPath == "/") }
    }

    fun login(raw: String): Pair<String, String>? {
        val uri = owned(raw) ?: return null
        val provider = start.matchEntire(uri.rawPath)?.groupValues?.get(1) ?: return null
        val query = uri.rawQuery ?: return null
        if (uri.rawFragment != null || !query.startsWith("next=") || query.contains('&')) return null
        val next = runCatching { URLDecoder.decode(query.substring(5), "UTF-8") }.getOrNull() ?: return null
        return destination(next)?.let { provider to next }
    }

    fun authorize(path: String): String? = if (Regex("/api/apple/authorize\\?ticket=[A-Za-z0-9_-]{43}").matches(path)) origin + path else null

    fun callback(raw: String): String? =
        Regex("dev\\.biggo-analytics\\.tangwong://auth\\?code=([A-Za-z0-9_-]{43})").matchEntire(raw)?.groupValues?.get(1)

    fun external(raw: String): Boolean {
        val url = runCatching { URI(raw) }.getOrNull() ?: return false
        return url.scheme == "https" && url.host != null && url.rawUserInfo == null && url.host != origin.substring(8)
    }
}
