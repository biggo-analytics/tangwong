// Optional secrets (not in wrangler.jsonc, so `wrangler types` does not know them).
interface Env {
  /**
   * Bearer token for the operator endpoints under /api/admin (at least 32 characters). Unset = disabled.
   * Generate and set it yourself: see docs/DEPLOY.md. Never commit it.
   */
  ADMIN_TOKEN?: string;
  /**
   * How to reach whoever runs this deployment about personal data: an e-mail address or an https:// link.
   * Shown on /privacy. Set it as a secret (`wrangler secret put PRIVACY_CONTACT`) so it stays out of the repo.
   */
  PRIVACY_CONTACT?: string;
  /** Cloudflare Realtime TURN key id. With the token below, voice/video also works behind strict NATs. */
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
  /** Google sign-in (OAuth client of type "Web application"). */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** LINE Login channel. */
  LINE_LOGIN_CHANNEL_ID?: string;
  LINE_LOGIN_CHANNEL_SECRET?: string;
  /** LINE Messaging API channel for group reminders (a LINE Official Account bot). */
  LINE_BOT_CHANNEL_SECRET?: string;
  LINE_BOT_ACCESS_TOKEN?: string;
  /**
   * YouTube Data API v3 key (Google Cloud, "YouTube Data API v3", restricted to that API). With it the house music
   * panel can search by words; without it people paste YouTube links only. Set it as a secret, never commit it.
   */
  YOUTUBE_API_KEY?: string;
  /** Only the e2e server sets this (playwright.config.ts): the music lookup and search answer fixed text, no network. */
  E2E_FAKE_YOUTUBE?: string;
}
