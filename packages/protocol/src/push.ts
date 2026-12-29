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
  calls: 256,
  invites: 512,
  tasks: 1024,
} as const;
export const PUSH_MASK_MAX = 2047;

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
  /** An open page shows this itself (a call, a knock, an invitation): a window on screen needs no notification. */
  live?: true;
  /** A call or knock that is still waiting: it stays on a desktop's screen, and Android rings it louder. */
  wait?: true;
  /** The call was answered on another device: take the ringing notification away. */
  done?: true;
  /** A title without any name, for the carrier that reads titles (Google, for the Android app). */
  safeTitle?: string;
}

/** What one person wants of another right now. */
export type CallWhat =
  'talk' | 'poke' | 'knock' | 'room-knock' | 'meet-knock' | 'missed' | 'answered' | 'game' | 'group';

const CALL_TEXT: Record<CallWhat, (name: string, house: string, clock: string) => [string, string]> = {
  talk: (n, h) => [`${n} · โทรหาคุณ`, `ชวนคุยส่วนตัว ที่ ${h} แตะเพื่อรับสาย`],
  poke: (n, h) => [`${n} · เรียกคุณ`, `อยากให้ไปคุยด้วยที่ ${h}`],
  knock: (n) => [`${n} · เคาะประตู`, 'รออยู่หน้าห้องกระซิบ รอคุณเปิดให้'],
  'room-knock': (n) => [`${n} · เคาะประตู`, 'รออยู่หน้าห้องของคุณ รอคุณเปิดให้'],
  'meet-knock': (n) => [`${n} · เคาะประตู`, 'รออยู่หน้าห้องประชุม รอคุณเปิดให้'],
  missed: (n, h, at) => [`สายที่ไม่ได้รับจาก${n}`, `โทรหาคุณเมื่อ ${at} แตะเพื่อกลับไปที่ ${h}`],
  answered: (n, h) => [`ตอบสายของ ${n} แล้ว`, `ที่ ${h}`],
  game: (n, h) => [`${n} · ชวนเล่นเกม`, `แตะเพื่อตอบคำชวนที่ ${h}`],
  group: (n, h) => [`${n} · ชวนคุยกลุ่ม`, `แตะเพื่อตอบคำชวนที่ ${h}`],
};

/** The title and text of the notification, the same from the page and from the house's push. */
export const callText = (what: CallWhat, name: string, house: string, clock: string) =>
  CALL_TEXT[what](name, house, clock);

const invite = (what: CallWhat) => what === 'game' || what === 'group';
/** Still waiting for an answer. */
export const callWaits = (what: CallWhat) => !invite(what) && what !== 'missed' && what !== 'answered';
/** One person's calls (`c`) or invitations (`i`): the end of the notification tag, so a newer one replaces it. */
export const callKey = (what: CallWhat, uid: string) => `${invite(what) ? 'i' : 'c'}:${uid}`;
