// Optional secrets (not in wrangler.jsonc, so `wrangler types` does not know them).
interface Env {
  /** Cloudflare Realtime TURN key id. With the token below, voice/video also works behind strict NATs. */
  TURN_KEY_ID?: string;
  TURN_KEY_API_TOKEN?: string;
}
