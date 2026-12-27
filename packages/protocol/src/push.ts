/*
 * Web Push (ADR 0019): a member asks one house to notify this browser while they are not in the house. The browser
 * gives a PushSubscription; its JSON form (endpoint + keys) is what the page sends to the house and what is stored.
 */
import * as v from 'valibot';

/** Longest endpoint URL kept. Chrome, Firefox and Safari give ~200 characters; Edge (Windows push) up to ~500. */
export const PUSH_ENDPOINT_MAX = 2048;
/** Devices one person can have notified by one house. Subscribing another one drops their oldest. */
export const PUSH_MAX_PER_PERSON = 4;
/** Subscriptions one house keeps in all. */
export const PUSH_MAX_PER_HOUSE = 200;

/** Per house and browser. Zero preserves legacy notifications. Bits are persisted, keep them stable. */
export const PUSH_MUTE = {
  direct: 1,
  activity: 2,
  events: 4,
  daily: 8,
  loans: 16,
  preview: 32,
  rooms: 64,
  notes: 128,
} as const;
export const PUSH_MASK_MAX = 255;

/** Base64url (no padding) of an uncompressed P-256 point (65 bytes, first byte 0x04): 87 characters starting "B". */
export const P256DH = /^B[A-Za-z0-9_-]{86}$/;
/** Base64url (no padding) of the 16-byte auth secret. */
export const PUSH_AUTH = /^[A-Za-z0-9_-]{22}$/;

/** `PushSubscription.toJSON()` as the page sends it (`expirationTime` and other extra fields are dropped). */
export const PushSubscriptionSchema = v.object({
  muted: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(PUSH_MASK_MAX))),
  endpoint: v.pipe(
    v.string(),
    v.maxLength(PUSH_ENDPOINT_MAX),
    v.url('bad_endpoint'),
    v.startsWith('http', 'bad_endpoint'),
  ),
  keys: v.object({
    p256dh: v.pipe(v.string(), v.regex(P256DH, 'bad_keys')),
    auth: v.pipe(v.string(), v.regex(PUSH_AUTH, 'bad_keys')),
  }),
});
export type PushSubscriptionJson = v.InferOutput<typeof PushSubscriptionSchema>;

/**
 * An Android app device (ADR 0019, FCM). Its Firebase registration token is stored as the endpoint `fcm:<token>`, so
 * it is one more kind of subscription: the same table, mute choices, test and delete, with no keys of its own.
 */
export const FCM_ENDPOINT = /^fcm:[A-Za-z0-9_:-]{60,400}$/;
export const FcmSubscriptionSchema = v.object({
  muted: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(PUSH_MASK_MAX))),
  endpoint: v.pipe(v.string(), v.regex(FCM_ENDPOINT, 'bad_endpoint')),
});
export const isFcmEndpoint = (endpoint: string) => FCM_ENDPOINT.test(endpoint);

/** Turning it off, or asking for a test, names this browser's endpoint. */
export const PushEndpointSchema = v.object({
  endpoint: v.pipe(v.string(), v.maxLength(PUSH_ENDPOINT_MAX)),
});

/** What the house answers about push: whether this server has keys (`on`), and its public key for subscribing. */
export interface PushInfo {
  on: boolean;
  /** Base64url of the server's P-256 public key (the VAPID key), or null when push is off. */
  key: string | null;
  /** The server can send to Android app devices through FCM (an optional field; older pages ignore it). */
  fcm?: boolean;
}

/** The decrypted push message the service worker shows. Kept small: the house name, who, and a short preview. */
export interface PushPayload {
  v: 1;
  /** A redacted notification must remain visible without previews, including on iOS. */
  private?: true;
  /** The house name. */
  title: string;
  body: string;
  /** Notifications with the same tag replace each other (one per conversation, event or test). */
  tag: string;
  /** Where a tap opens, a path on this site (`/h/<house id>`). */
  url: string;
}
