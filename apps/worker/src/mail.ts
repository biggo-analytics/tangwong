/*
 * A notice as a mail, and its way out (ADR 0055). Rust writes the page and the plain text (rust/src/mail.rs); this file
 * says who it is from, adds the links and hands it to Cloudflare Email Service. Who gets it is decided in mail-office.ts.
 */
import { MAIL_TOPIC_TEXT, type MailTopic } from '@tangwong/protocol/mail';
import { sign, verify } from './auth';
import { oneLine, textKernel } from './text-wasm';
import { wasm } from './wasm';

/** News about the account itself has no switch: it may be about somebody else who uses it. */
export type MailAbout = MailTopic | 'account';

/** What a house, the report box or the Worker hands over. It names a person by uid, never an address. */
export interface MailDraft {
  /** The same thing for the same person goes out once, however often it is handed over. */
  id: string;
  /** A newer notice of one thread takes the place of an older one that still waits. */
  thread?: string;
  about: MailAbout;
  /** The name of the house, for the top of the mail. */
  place?: string;
  subject: string;
  title: string;
  lines: string[];
  facts?: (readonly [name: string, value: string])[];
  /** A button that opens a page of this site. `path` starts with "/". */
  action?: { label: string; path: string };
  notes?: string[];
  /** Why this reached them, when it is not a topic they switched on. */
  why?: string;
  /** A code to type, instead of a button. */
  code?: string;
  /** Not worth sending after this. */
  until?: number;
  /** 0 somebody waits for it on the screen · 1 a notice (the default) · 2 a summary, the first to wait on a busy day. */
  rank?: 0 | 1 | 2;
}

export interface Rendered {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
}

const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
/**
 * The domain that sends, and that every link people open from a mail goes to. Null when this site sends no mail: then
 * nothing about mail is shown, and nothing is queued.
 */
export function mailDomain(env: Env): string | null {
  const domain = env.MAIL_DOMAIN?.trim().toLowerCase() ?? '';
  return DOMAIN.test(domain) && (env.EMAIL || env.E2E_FAKE_MAIL === '1') ? domain : null;
}

export const MAIL_OFF = '/api/mail/off';
/** The link that stops one topic. It works without signing in and for good, so it carries its own proof. */
export async function offKey(env: Env, ref: string, topic: MailTopic): Promise<string> {
  return `${ref}.${topic}.${(await sign(env.SESSION_SECRET, `mail-off|${ref}|${topic}`)).slice(0, 43)}`;
}
export async function readOffKey(env: Env, key: string): Promise<{ ref: string; topic: string } | null> {
  const [ref = '', topic = '', proof = '', rest] = key.split('.');
  if (rest !== undefined || !/^[a-z0-9]{20}$/.test(ref) || !/^[a-z]{1,16}$/.test(topic)) return null;
  return (await verify(env.SESSION_SECRET, `mail-off|${ref}|${topic}`, proof)) ? { ref, topic } : null;
}

/** `ref` is the box's own random name; without it (an address nobody has confirmed, or a last mail) there is nothing to stop. */
export async function renderMail(env: Env, domain: string, draft: MailDraft, ref?: string): Promise<Rendered> {
  const site = `https://${domain}`;
  const app = env.APP_NAME;
  const topic = draft.about === 'account' ? null : draft.about;
  const key = ref && topic ? await offKey(env, ref, topic) : null;
  const why =
    draft.why ??
    (topic
      ? `ได้รับเพราะคุณเปิดรับอีเมลเรื่อง “${MAIL_TOPIC_TEXT[topic][0]}” จาก${app}`
      : `ส่งเพราะเป็นเรื่องความปลอดภัยของบัญชี${app}ของคุณ`);
  const fields: [string, string][] = [
    ['b', app],
    ['p', draft.lines[0] ?? draft.title],
    ['t', draft.title],
    ['w', why],
  ];
  if (draft.place) fields.push(['h', draft.place]);
  for (const line of draft.lines) fields.push(['l', line]);
  for (const [name, value] of draft.facts ?? []) fields.push(['f', name], ['v', value]);
  if (draft.code) fields.push(['c', draft.code]);
  if (draft.action) fields.push(['a', draft.action.label], ['u', `${site}${draft.action.path}`]);
  for (const note of draft.notes ?? []) fields.push(['n', note]);
  if (ref) fields.push(['s', `${site}/?account=1`], ['S', 'ตั้งค่าอีเมล']);
  if (key) fields.push(['x', `${site}${MAIL_OFF}?k=${key}`], ['X', 'หยุดส่งเรื่องนี้']);
  const headers: Record<string, string> = { 'Auto-Submitted': 'auto-generated', 'Content-Language': 'th' };
  if (key) {
    // The mail provider's server calls this one, so it goes where no bot rule of the zone stops a server (FEED_ORIGIN).
    headers['List-Unsubscribe'] = `<${env.FEED_ORIGIN || site}${MAIL_OFF}?k=${key}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }
  return {
    subject: oneLine(draft.subject, 120),
    html: textKernel(fields, () => wasm.mail_html()),
    text: textKernel(fields, () => wasm.mail_text()),
    headers,
  };
}

/** Why a mail did not go out, as the kernel `mail_retry` counts them, and two that no second try can help. */
export const FAILED = { busy: 0, quota: 1, setup: 2, address: 3, content: 4 } as const;
export type Failed = (typeof FAILED)[keyof typeof FAILED];

const QUOTA = new Set(['E_DAILY_LIMIT_EXCEEDED']);
const BUSY = new Set(['E_RATE_LIMIT_EXCEEDED', 'E_DELIVERY_FAILED', 'E_INTERNAL_SERVER_ERROR']);
const ADDRESS = new Set(['E_RECIPIENT_SUPPRESSED']);
/** Whoever runs the site has to do something first: add the domain, change the plan, talk to Cloudflare. */
const SETUP = new Set([
  'E_SENDER_NOT_VERIFIED',
  'E_SENDER_DOMAIN_NOT_AVAILABLE',
  'E_SENDER_DOMAIN_NOT_CONFIGURED',
  'E_EMAIL_SENDING_NOT_READY',
  'E_RECIPIENT_NOT_ALLOWED',
  'E_RECIPIENT_PLAN_RESTRICTED',
  'E_ACCOUNT_SUSPENDED',
]);

export function whyFailed(err: unknown): { kind: Failed; code: string } {
  const found = err instanceof Error && 'code' in err && typeof err.code === 'string' ? err.code : '';
  const code = /^E_[A-Z_]{2,60}$/.test(found) ? found : '';
  if (QUOTA.has(code)) return { kind: FAILED.quota, code };
  if (ADDRESS.has(code)) return { kind: FAILED.address, code };
  if (SETUP.has(code)) return { kind: FAILED.setup, code };
  // a code we do not know is about the mail itself (a header, the size); no code at all is a network that failed
  if (code && !BUSY.has(code)) return { kind: FAILED.content, code };
  if (err instanceof TypeError) return { kind: FAILED.content, code: 'type_error' };
  return { kind: FAILED.busy, code: code || 'unreachable' };
}

/** Hand one mail to the service. The address goes nowhere else: no log line has it. */
export async function sendMail(
  env: Env,
  domain: string,
  to: string,
  mail: Rendered,
): Promise<{ kind: Failed; code: string } | null> {
  try {
    if (!env.EMAIL) return { kind: FAILED.setup, code: 'no_binding' };
    await env.EMAIL.send({
      to,
      from: { email: `noreply@${domain}`, name: env.APP_NAME },
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      headers: mail.headers,
    });
    return null;
  } catch (err) {
    return whyFailed(err);
  }
}
