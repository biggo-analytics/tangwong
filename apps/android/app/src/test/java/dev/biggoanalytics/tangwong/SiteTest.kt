package dev.biggoanalytics.tangwong

import org.junit.Assert.*
import org.junit.Test

class SiteTest {
    private val site = Site("stage.example.com")
    private val home = site.home
    private val house = home + "h/abcde12345"
    private val token = "a".repeat(43)

    @Test fun diagnosticBudgetDoesNotRetryOrLogRawErrors() {
        val budget = DiagnosticBudget()
        assertTrue(budget.take(Failure.Navigation))
        assertFalse(budget.take(Failure.Navigation))
        assertTrue(budget.take(Failure.Renderer))
        budget.paused = true
        assertFalse(budget.take(Failure.Http))
        assertEquals("renderer_stopped", Failure.Renderer.code)
    }

    @Test fun navigationAndCapture() {
        assertTrue(site.page(home))
        assertTrue(site.page(home + "privacy"))
        assertTrue(site.page(home + "updates"))
        assertTrue(site.capture(site.origin, house))
        assertFalse(site.capture(site.origin, home))
        assertFalse(site.capture("https://another.invalid", house))
        for (bad in listOf("http://stage.example.com/", "https://user@stage.example.com/",
            "https://stage.example.com.bad/", home + "%2f", home + "api/me", house + "/../", "javascript:void(0)")) {
            assertFalse(site.page(bad))
        }
    }

    @Test fun safeHouseLinks() {
        for (suffix in listOf("", "/", "?m=c1-3", "?task=3.14",
                "?meet=meet", "?meet=rm12", "?table=dum-2", "?event=4", "?visit=046fc325-0734-4eb4-a020-b31050b14b2f", "?invite=1900000000.$token")) {
            assertEquals(house + suffix, site.link(" " + house + suffix + "\n"))
        }
        for (bad in listOf("?meet=rm00", "?table=dum-2&login=1", "?event=0", "?visit=invalid", "?m=c1-3&next=/", "#fragment", "?invite=invalid", "?task=3.2%0A", "?login=1"))
            assertNull(site.link(house + bad))
    }

    @Test fun signInAndCallback() {
        val start = home + "api/auth/google/start?next=%2Fh%2Fabcde12345"
        assertEquals("google" to "/h/abcde12345", site.login(start))
        assertNull(site.login(start + "&next=%2F"))
        assertNull(site.login(home + "api/auth/google/start?next=%2F%2Fbad.invalid"))
        assertNull(site.destination("//bad.invalid"))
        assertNull(site.destination("/api/me"))
        assertNull(site.authorize("/api/apple/authorize?ticket=$token&host=bad"))
        assertEquals(token, site.callback("dev.biggo-analytics.tangwong://auth?code=$token"))
        assertNull(site.callback("dev.biggo-analytics.tangwong://auth?code=$token#other"))
    }

    @Test fun attachmentBoundaries() {
        val url = home + "api/houses/abcde12345/files/f1234567890abcde"
        assertTrue(site.attachment(url))
        assertFalse(site.attachment(url + "?target=bad"))
        assertFalse(site.attachment(url.replace("stage", "other")))
        assertFalse(site.external("intent://somewhere"))
        assertFalse(site.external(site.home))
        assertTrue(site.external("https://another.invalid/"))
    }
}
