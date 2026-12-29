# Client error reports

Use the production Worker’s **Logs** view. Filter on the structured field `msg = client_error`, count by
`platform`, `source`, `code`, `app_version` and `build`, then compare with the previous release. For web and manual
events, `build` identifies the web bundle (the number in `build.json`). For native callbacks it identifies the
installed application build. Older app shells may provide only a platform hint. No stable identifier is collected.
These are counts of reports. The number of distinct people affected is unknown.

## Rollout

1. In a preview, try an intentional script error twice in one tab using synthetic data. Check for one POST returning
   204 without a cookie, page path or exception text. Check that a disallowed origin, an extra property and an
   oversized body are rejected. Inspect the log fields and the request metadata separately.
2. Deploy the web bundle and Worker first. Ship each signed native app through its normal release process after
   testing it. Simulate a failed main navigation and renderer loss. Apple test builds, Android debug builds and the
   Windows smoke test skip native reporting. Never use real customer data in a test.
3. Check **Billable Usage** before enabling and again after 24 hours. Check Worker requests and CPU as well as
   Observability ingestion and storage. The latter are shared across the account. Use the default seven-day log
   retention, no exports or session recording. Review [pricing](https://developers.cloudflare.com/observability/pricing/)
   and [Issues beta terms](https://developers.cloudflare.com/workers/observability/issues/) before any plan change.

## Controls and triage

- The browser uses session storage to suppress repeats per build, up to five codes per tab. Embedded pages reserve
  three of those slots for native failures. Native clients deduplicate in process memory. Delivery is best effort,
  with short timeouts and no retries. A failed upload cannot trigger another report.
- Set the optional Worker secret `CLIENT_ERRORS_DISABLED` to `all` or a comma-separated list such as `ios,android`
  to return 410 and pause those clients for the rest of their session. Remove it to resume in new sessions.
  To disable browser submissions at the source, build the web app with `VITE_CLIENT_ERRORS=off`. A server-side
  rejection still consumes a request. For abusive traffic, apply an edge rule specifically to this path.
- Use **Issues** for Worker exceptions, failed invocations and server errors. Client events are ordinary structured
  logs to avoid allowing public callers to create incidents directly. In Logs, start with a saved filter for each
  critical code and compare ten-minute counts per version. A suggested alert threshold is five reports per ten
  minutes with an hour between notifications. Connect only an approved notification destination.
- `unexpected_exit_reported` is a voluntary report from the privacy page after restarting. The user sees the exact
  payload before sending. It describes the current version. It cannot establish why the previous process exited.
  Use Xcode Organizer or Android vitals on supported store builds when a native crash trace is needed.
