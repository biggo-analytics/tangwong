# Client error reports

Use the production Worker’s **Logs** view. Filter on the structured field `msg = client_error`, count by
`platform`, `source`, `code`, `app_version` and `build`, then compare with the previous release. For web and manual
events, `build` identifies the web bundle (the number in `build.json`). For native callbacks it identifies the
installed application build. Older app shells may provide only a platform hint. No stable identifier is collected.
These are counts of reports. The number of distinct people affected is unknown.

Browsers and the native apps send these reports by themselves. They are separate from what people write in the
**แจ้งปัญหาหรือเสนอไอเดีย** form ("Report an issue or suggest an idea"), which operators read on `/admin`
([operations.md](operations.md), in Thai). Nothing on `/admin` counts the reports of this page.

## What is reported

| `source`  | `platform`                           | `code`                     | Sent when                                                     |
| --------- | ------------------------------------ | -------------------------- | ------------------------------------------------------------- |
| `web`     | All five: `web` and the four apps    | `script_error`             | A script error reaches the window                             |
| `web`     | All five                             | `unhandled_rejection`      | Nothing handles the failure of a promise                      |
| `web`     | All five                             | `render_failed`            | A screen, or the New Year countdown, breaks while it is drawn |
| `web`     | All five                             | `chunk_failed`             | A part of the app that loads on demand cannot be fetched      |
| `manual`  | All five                             | `unexpected_exit_reported` | A person sends it from `/privacy`                             |
| `webview` | `macos`, `ios`, `android`, `windows` | `navigation_failed`        | The page cannot be opened                                     |
| `webview` | `macos`, `ios`, `android`, `windows` | `renderer_stopped`         | A process that shows the page stops                           |
| `webview` | `android`                            | `http_failed`              | The page answers with an HTTP error                           |
| `webview` | `windows`                            | `initialization_failed`    | WebView2 does not start                                       |
| `sparkle` | `macos`                              | `updater_start_failed`     | The updater of the Mac app cannot start                       |

`app_version` is always present for `webview` and `sparkle`. The page sends it when the app names its version in the
user agent. The web listeners run in production builds only, and not on `/admin`.

The native reports (`webview` and `sparkle`) came to `main` on 2026-12-29. As of 2026-12-31 no published app contains them:
the newest are Mac 0.4.1, Android 0.1.2 and Windows 0.1.0. They start with the next release of each app. The page inside
those apps already sends the `web` codes.

The endpoint is `POST /api/client-errors`. It needs no session, and its rate limit is separate from every other
endpoint: 30 requests in 60 seconds for one address.

| Answer | Meaning                                                                                            |
| ------ | -------------------------------------------------------------------------------------------------- |
| 204    | Accepted: one `client_error` line in the logs                                                      |
| 400    | No `Origin` header, a query string, a body that is not JSON, or a field or value outside the table |
| 403    | An origin that is not allowed                                                                      |
| 410    | Paused with `CLIENT_ERRORS_DISABLED`                                                               |
| 413    | A body over 1,024 bytes                                                                            |
| 429    | Over the rate limit                                                                                |

## Rollout

1. In a preview, try an intentional script error twice in one tab using synthetic data. Check for one POST returning
   204 without a cookie, page path or exception text. The preview workflow already checks the endpoint of every
   preview with [`scripts/preview-diagnostics.mjs`](../scripts/preview-diagnostics.mjs): it accepts the valid formats
   and rejects a disallowed origin, an extra property and an oversized body. Add new codes to that script. Inspect
   the log fields and the request metadata separately.
2. Deploy the web bundle and Worker first. Ship each native app through its normal release process after testing it.
   Simulate a failed main navigation and renderer loss. Apple test builds, Android debug builds and the Windows smoke
   test skip native reporting. Never use real customer data in a test.
3. Check **Billable Usage** before enabling and again after 24 hours. Check Worker requests and CPU as well as
   Observability ingestion and storage. The latter are shared across the account. Use the default seven-day log
   retention, no exports or session recording. Review [pricing](https://developers.cloudflare.com/observability/pricing/)
   and [Issues beta terms](https://developers.cloudflare.com/workers/observability/issues/) before any plan change.

## Controls and triage

- The browser uses session storage to suppress repeats per build, up to five codes per tab. Embedded pages reserve
  three of those slots for native failures. Native clients deduplicate in process memory, up to three codes until the
  app closes. Delivery is best effort, with timeouts of four seconds and no retries. A failed upload cannot trigger
  another report. The browser stops for the rest of its session after a 410, a 429 or a server error, and a native app
  after any answer other than 204.
- Set the optional Worker secret `CLIENT_ERRORS_DISABLED` to `all` or a comma-separated list such as `ios,android`
  to return 410 and pause those clients for the rest of their session. Remove it to resume in new sessions.
  To disable browser submissions at the source, build the web app with `VITE_CLIENT_ERRORS=off`. A server-side
  rejection still consumes a request. For abusive traffic, apply an edge rule specifically to this path.
- Use **Issues** for Worker exceptions, failed invocations and server errors. Client events are ordinary structured
  logs to avoid allowing public callers to create incidents directly. In Logs, start with a saved filter for each
  critical code and compare ten-minute counts per version. A suggested alert threshold is five reports per ten
  minutes with an hour between notifications. Connect only an approved notification destination.
- `unexpected_exit_reported` is a voluntary report from the privacy page after restarting. The person opens
  **แจ้งว่าแอปปิดเองครั้งก่อน** ("Report that the app closed by itself last time") and sees the exact payload before
  sending. It describes the current version. It cannot establish why the previous process exited. Use Xcode Organizer
  or Android vitals on supported store builds when a native crash trace is needed.
