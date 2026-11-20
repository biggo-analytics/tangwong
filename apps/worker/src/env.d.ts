// Optional secrets (not in wrangler.jsonc, so `wrangler types` does not know them).
interface Env {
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
}
