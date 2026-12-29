package dev.biggoanalytics.tangwong

import org.junit.Assert.*
import org.junit.Test

class PushTest {
    private val site = Site("stage.example.com")
    private val token = "a".repeat(22) + ":APA91b" + "x".repeat(120)

    @Test fun tokenShape() {
        assertTrue(FcmToken.valid(token))
        for (bad in listOf(null, "", "short", token + " ", "$token\"}", "a".repeat(401), "bad/token" + "x".repeat(70)))
            assertFalse(FcmToken.valid(bad))
    }

    @Test fun pageStateIsJustThreeFields() {
        assertEquals("""{"configured":true,"allowed":false,"token":"$token"}""", PushState.json(true, false, token))
        // a token that is not one never reaches the page
        assertEquals("""{"configured":false,"allowed":true,"token":""}""", PushState.json(false, true, "\"}<script>"))
        assertEquals("""{"configured":false,"allowed":true,"token":""}""", PushState.json(false, true, null))
    }

    @Test fun noticeKeepsTextShortAndOpensOnlyThisSite() {
        val data = mapOf("title" to "บ้านริมคลอง", "body" to "มีการแจ้งเตือนใหม่", "tag" to "abcde12345:d:u1", "url" to "/h/abcde12345?ch=3")
        assertEquals(Notice("บ้านริมคลอง", "มีการแจ้งเตือนใหม่", "abcde12345:d:u1", site.origin + "/h/abcde12345?ch=3"), Notices.parse(data, site))
        // anything that is not a page of this site opens the home page instead
        for (bad in listOf("https://evil.example/h/abcde12345", "//evil.example/", "/api/me", "/h/abcde12345/../x", "javascript:1", "h/abcde12345", "/" + "a".repeat(300)))
            assertEquals(site.home, Notices.parse(data + ("url" to bad), site)?.url)
        assertEquals(site.home, Notices.parse(data - "url", site)?.url)
    }

    @Test fun tappingOpensOnlyAHouseOrOneRoom() {
        val house = site.origin + "/h/abcde12345"
        for (ok in listOf(house, "$house/", "$house?ch=3", "$house?note=12")) assertTrue(ok, site.notice(ok))
        for (bad in listOf(site.home, site.origin + "/privacy", "$house?invite=1900000000." + "a".repeat(43), "$house?task=3.14", "$house?ch=3&x=1",
            "$house?ch=x", "$house#f", "https://evil.example/h/abcde12345", "$house?ch=" + "1".repeat(120), null)) assertFalse(bad, site.notice(bad))
    }

    @Test fun noticeNeedsTitleAndBodyAndCleansThem() {
        assertNull(Notices.parse(mapOf("body" to "x"), site))
        assertNull(Notices.parse(mapOf("title" to "x"), site))
        assertNull(Notices.parse(mapOf("title" to "  ", "body" to "x"), site))
        val n = Notices.parse(mapOf("title" to "a\u0000b\nc".repeat(40), "body" to "z".repeat(500), "tag" to "bad tag!"), site)!!
        assertEquals(60, n.title.length)
        assertFalse(n.title.any { it.isISOControl() })
        assertEquals(160, n.body.length)
        assertEquals("house", n.tag)
        assertFalse(n.call || n.live)
        val ringing = Notices.parse(mapOf("title" to "x", "body" to "y", "call" to "1", "live" to "1"), site)!!
        assertTrue(ringing.call && ringing.live && !ringing.done)
        assertTrue(Notices.parse(mapOf("title" to "x", "body" to "y", "done" to "1"), site)!!.done)
    }
}
