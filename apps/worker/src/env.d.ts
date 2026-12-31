// Optional secrets (not in wrangler.jsonc, so `wrangler types` does not know them).
interface Env {
  /** Optional emergency stop. "all", or comma-separated client platforms. */
  CLIENT_ERRORS_DISABLED?: string;
  /** 'new' enrolls new houses only. Existing memberships stay unchanged. */
  PLAN_ENROLLMENT?: string;
  /** Optional provider credentials. Never exposed to house clients. */
  TEAM_INTEGRATIONS?: string;
  /**
   * Optional, so room admins can connect GitHub themselves (ADR 0037): one GitHub App for the whole service.
   * All three, or the button is hidden. The private key is base64 of PKCS #8 DER.
   */
  TEAM_GITHUB_APP_ID?: string;
  TEAM_GITHUB_PRIVATE_KEY?: string;
  TEAM_GITHUB_CLIENT_SECRET?: string;
  /** Optional: the App's one webhook secret (at least 16 characters). Unset = self-connected rooms fetch by hand. */
  TEAM_GITHUB_WEBHOOK_SECRET?: string;
  /** Optional, both for self-connected Trello: the Trello API key and 32 random bytes (base64) that seal tokens. */
  TEAM_TRELLO_KEY?: string;
  TEAM_TOKEN_KEY?: string;
  /** Only the e2e server sets this: team connections talk to a fixed fake, no network. */
  E2E_FAKE_TEAM?: string;
  /** Optional JSON secret scoped to one house, one room and the daily Slack channel. */
  SLACK_STANDUP?: string;
  /**
   * Bearer token for the operator endpoints under /api/admin (at least 32 characters). Unset = disabled.
   * Generate and set it yourself: see docs/DEPLOY.md. Never commit it.
   */
  ADMIN_TOKEN?: string;
  /** Dedicated Cloudflare Access application for the admin monitor. Both required. */
  MONITOR_ACCESS_TEAM?: string;
  MONITOR_ACCESS_AUD?: string;
  /** Optional comma-separated Access subjects allowed to manage monitor incidents and feature switches. */
  MONITOR_OPERATOR_SUBS?: string;
  /** Google Analytics 4 Measurement ID (G-…). Unset = no analytics script and no analytics settings (ADR 0029). */
  GA_MEASUREMENT_ID?: string;
  /**
   * Optional: the account id and a token with only "Account Analytics: Read", so the monitor shows Cloudflare's own
   * TURN and SFU traffic. Both required; set the token as a secret.
   */
  CF_ACCOUNT_ID?: string;
  CF_ANALYTICS_TOKEN?: string;
  /**
   * How to reach whoever runs this deployment about personal data: an e-mail address or an https:// link.
   * Shown on /privacy. Set it as a secret (`wrangler secret put PRIVACY_CONTACT`) so it stays out of the repo.
   */
  PRIVACY_CONTACT?: string;
  /** Cloudflare Realtime TURN key id. With the token below, voice/video also works behind strict NATs. */
  TURN_KEY_ID?: string;
  /** Optional Realtime SFU application. Both settings are required. */
  SFU_APP_ID?: string;
  SFU_APP_SECRET?: string;
  TURN_KEY_API_TOKEN?: string;
  /**
   * Notices by e-mail (ADR 0055): this site's own domain, once it is set up for sending in Cloudflare Email Service.
   * Mail comes from noreply@<domain> and links to https://<domain>. Unset = no mail, and nothing about it is shown.
   */
  MAIL_DOMAIN?: string;
  /** Optional: the most mails a day for the whole site (300 when unset). */
  MAIL_PER_DAY?: string;
  /** Google sign-in (OAuth client of type "Web application"). */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** LINE Login channel. */
  LINE_LOGIN_CHANNEL_ID?: string;
  LINE_LOGIN_CHANNEL_SECRET?: string;
  /** Microsoft sign-in (Microsoft Entra app registration, "Accounts in any organizational directory and personal Microsoft accounts"). */
  MICROSOFT_CLIENT_ID?: string;
  MICROSOFT_CLIENT_SECRET?: string;
  /** Facebook Login (Meta for Developers app, "Authenticate and request data from users with Facebook Login"). */
  FACEBOOK_APP_ID?: string;
  FACEBOOK_APP_SECRET?: string;
  /** Discord sign-in (Discord Developer Portal application, OAuth2). */
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  /** GitHub sign-in (a GitHub OAuth app). */
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  /** LINE Messaging API channel for group reminders (a LINE Official Account bot). */
  LINE_BOT_CHANNEL_SECRET?: string;
  LINE_BOT_ACCESS_TOKEN?: string;
  /**
   * YouTube Data API v3 key (Google Cloud, "YouTube Data API v3", restricted to that API). With it the house music
   * panel can search by words; without it people paste YouTube links only. Set it as a secret, never commit it.
   */
  YOUTUBE_API_KEY?: string;
  /**
   * Only the e2e server sets this (playwright.config.ts): POST /api/houses may ask for `map: 'v1'`, a house with the map every house made
   * before map versions has (the built-in meeting room beside it). Never set it in production: a new house always gets the newest map.
   */
  E2E_OLD_MAP?: string;
  /** Only the e2e server sets this (playwright.config.ts): the music lookup and search answer fixed text, no network. */
  E2E_FAKE_YOUTUBE?: string;
  /**
   * Web Push (ADR 0019): the server's P-256 private key, PKCS #8 DER in base64url. The public key is derived from it.
   * Unset = push is off (the page hides the switch). Make and set one with `pnpm vapid`; never commit or print it.
   */
  VAPID_PRIVATE_KEY?: string;
  /**
   * Android app notifications through FCM HTTP v1 (ADR 0019): a Google service account key (the JSON file as one
   * string) with the Firebase Cloud Messaging API enabled. Unset = Android devices are not notified (web push is
   * unaffected). Set it with `wrangler secret put FCM_SERVICE_ACCOUNT`; never commit or print it.
   */
  FCM_SERVICE_ACCOUNT?: string;
  /**
   * Only the tests and the e2e server set this: mails are kept in the mail office, where /api/e2e/mail reads them, and
   * none is sent. Never set it in production.
   */
  E2E_FAKE_MAIL?: string;
  /**
   * Only the e2e server sets this (playwright.config.ts): /api/e2e/push/:box is a fake push service on the site itself
   * that records what it receives, and the houses may send to it. Never set it in production.
   */
  E2E_FAKE_PUSH?: string;
}
