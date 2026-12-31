/*
 * Notices by e-mail (ADR 0055). A person gives an address, confirms it with a code that was sent there, and picks what
 * they want mail about. The address is kept in one place on the server and is shown to nobody but its owner: a house
 * hands over a notice for a member, never for an address.
 */
import * as v from 'valibot';

/** What a mail can be about. A person switches each of them; news about the account itself always goes out. */
export const MAIL_TOPICS = ['leave', 'calendar', 'house', 'report'] as const;
export type MailTopic = (typeof MAIL_TOPICS)[number];
export const isMailTopic = (x: string): x is MailTopic => (MAIL_TOPICS as readonly string[]).includes(x);

/** What somebody gets who gave an address and chose nothing: whatever asks them to act or tells them a result. */
export const MAIL_DEFAULT: Record<MailTopic, boolean> = {
  leave: true,
  calendar: true,
  house: true,
  report: true,
};

/** Each topic in Thai: its name and what it covers, for the settings and for the page behind "หยุดส่ง". */
export const MAIL_TOPIC_TEXT: Record<MailTopic, readonly [name: string, hint: string]> = {
  leave: ['ลางาน', 'คำขอที่รอคุณตอบ ผลของคำขอ และงานที่มีคนฝากไว้ช่วงลา'],
  calendar: ['นัดหมาย', 'เมื่อมีคนเชิญ เปลี่ยน หรือยกเลิกนัดของคุณ และตารางของวันถ้าคุณเปิดไว้ในปฏิทิน'],
  house: ['บ้านและสิทธิ์', 'เมื่อได้เป็นเจ้าของบ้าน ถูกนำออก หรือบ้านถูกลบ'],
  report: ['เรื่องที่แจ้งทีมงาน', 'เมื่อทีมงานตอบหรือปิดเรื่องที่คุณแจ้ง'],
};

/** RFC 5321: a whole address is at most 254 characters. */
export const MAIL_ADDRESS_MAX = 254;
export const MAIL_CODE_LENGTH = 6;
/** How long a code works, and how soon another one can be asked for. */
export const MAIL_CODE_MS = 15 * 60_000;
export const MAIL_AGAIN_MS = 60_000;
/** Wrong codes before a new one is needed. */
export const MAIL_CODE_TRIES = 5;

export const MailAddressSchema = v.strictObject({
  address: v.pipe(v.string(), v.trim(), v.maxLength(MAIL_ADDRESS_MAX, 'bad_address'), v.email('bad_address')),
});
export const MailCodeSchema = v.strictObject({
  code: v.pipe(v.string(), v.trim(), v.regex(/^\d{6}$/, 'bad_code')),
});

/** Switch topics, or one house. An unknown topic from a newer page is refused, so the page never shows a false state. */
export const MailChoiceSchema = v.strictObject({
  topics: v.optional(v.strictObject(v.entriesFromList(MAIL_TOPICS, v.optional(v.boolean())))),
  house: v.optional(v.strictObject({ id: v.pipe(v.string(), v.regex(/^[a-z0-9]{10}$/)), on: v.boolean() })),
});
export type MailChoice = v.InferOutput<typeof MailChoiceSchema>;

/** The owner's own view of their mail settings. */
export interface MailSettings {
  /** Whether this site can send mail at all. When it cannot, nothing about mail is shown. */
  on: boolean;
  /** The confirmed address, or null. */
  address: string | null;
  /** An address that waits for its code: where the code went, until when it works, and when another may be asked for. */
  pending?: { address: string; until: number; again: number };
  /** An address known from a linked Google sign-in, to offer. It still has to be confirmed. */
  suggest?: string;
  /** Mail to the address came back, so nothing more is sent there until it is confirmed again. */
  trouble?: boolean;
  topics: Record<MailTopic, boolean>;
  /** Houses that may not send mail to this person. */
  quiet: string[];
}
