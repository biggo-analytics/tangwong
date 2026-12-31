import {
  isMailTopic,
  MAIL_TOPIC_TEXT,
  MailAddressSchema,
  MailChoiceSchema,
  MailCodeSchema,
  type MailSettings,
} from '@tangwong/protocol/mail';
import type { Context, Hono } from 'hono';
import * as v from 'valibot';
import { accounts } from './access';
import { mailOffice } from './house-wipe';
import { type App, body, fail, limit, limitNetwork, me, takeShare } from './http';
import { MAIL_OFF, type MailDraft, mailDomain, readOffKey } from './mail';
import type { MailRefusal } from './mail-office';

const STATUS: Record<MailRefusal, 400 | 404 | 409 | 429 | 503> = {
  mail_off: 404,
  mail_wait: 429,
  mail_many: 429,
  mail_failed: 503,
  mail_address: 400,
  mail_code_old: 409,
  mail_code_wrong: 400,
  mail_none: 409,
};

/** News about the account itself, to its confirmed address if there is one. It never holds up or fails the request. */
export function tellAccount(c: Context<App>, uid: string, draft: Omit<MailDraft, 'id' | 'about'>) {
  if (!mailDomain(c.env)) return;
  const notice = {
    uid,
    draft: { ...draft, id: `account:${crypto.randomUUID()}`, about: 'account' as const, rank: 0 as const },
  };
  c.executionCtx.waitUntil(
    mailOffice(c.env)
      .mailPost(null, [notice])
      .catch(() => undefined),
  );
}

export function mailRoutes(app: Hono<App>) {
  /** The settings as they are now, with an address to offer when a linked sign-in gave one. */
  const settings = async (c: Context<App>, uid: string): Promise<MailSettings> => {
    const mine = await mailOffice(c.env).mailSettings(uid);
    if (!mine.on || mine.address || mine.pending) return mine;
    const known = (await accounts(c).links(uid)).find((link) => link.email)?.email;
    return known ? { ...mine, suggest: known } : mine;
  };
  const answer = async (c: Context<App>, uid: string, done: { ok: true } | { ok: false; code: MailRefusal }) => {
    if (!done.ok) throw fail(STATUS[done.code], done.code);
    return c.json(await settings(c, uid));
  };
  const on = (c: Context<App>) => {
    if (!mailDomain(c.env)) throw fail(404, 'mail_off');
    return me(c).uid;
  };

  app.get('/api/me/email', async (c) => {
    const { uid } = me(c);
    return c.json(await settings(c, uid));
  });
  app.post('/api/me/email', async (c) => {
    const uid = on(c);
    await limit(c, 'mail');
    const { address } = await body(c, MailAddressSchema);
    if (!(await takeShare(c, 'mail'))) throw fail(429, 'mail_many');
    return answer(c, uid, await mailOffice(c.env).mailAsk(uid, address));
  });
  app.post('/api/me/email/confirm', async (c) => {
    const uid = on(c);
    await limit(c, 'mail');
    const { code } = await body(c, MailCodeSchema);
    return answer(c, uid, await mailOffice(c.env).mailConfirm(uid, code));
  });
  app.post('/api/me/email/topics', async (c) => {
    const uid = on(c);
    await limit(c, 'mail');
    return answer(c, uid, await mailOffice(c.env).mailChoose(uid, await body(c, MailChoiceSchema)));
  });
  app.post('/api/me/email/test', async (c) => {
    const uid = on(c);
    await limit(c, 'mail');
    await body(c, v.strictObject({}));
    return answer(c, uid, await mailOffice(c.env).mailTest(uid));
  });
  /** Also works while mail is off, so that an address can always be erased. */
  app.post('/api/me/email/remove', async (c) => {
    const { uid } = me(c);
    await limit(c, 'mail');
    await body(c, v.strictObject({}));
    await mailOffice(c.env).mailForget(uid);
    return c.json(await settings(c, uid));
  });

  // ---------- the link at the end of a mail ----------
  // Opening it changes nothing, because programs that check mail open every link. The button, or the mail program's own
  // "unsubscribe" (RFC 8058), sends the POST.
  app.get(MAIL_OFF, async (c) => {
    await limitNetwork(c, 'mail-off');
    const found = await readOffKey(c.env, c.req.query('k') ?? '');
    if (!found || !isMailTopic(found.topic)) return page(c, 'ลิงก์นี้ใช้ไม่ได้แล้ว', OPEN, 404);
    const name = MAIL_TOPIC_TEXT[found.topic][0];
    return page(
      c,
      `หยุดส่งอีเมลเรื่อง “${name}” ไหม`,
      `<p>เรื่องอื่นที่เปิดรับไว้ยังส่งเหมือนเดิม</p><form method="post"><button>หยุดส่งเรื่องนี้</button></form>`,
    );
  });
  app.post(MAIL_OFF, async (c) => {
    await limitNetwork(c, 'mail-off');
    const found = await readOffKey(c.env, c.req.query('k') ?? '');
    if (!found || !isMailTopic(found.topic)) return page(c, 'ลิงก์นี้ใช้ไม่ได้แล้ว', OPEN, 404);
    // an address that was removed since then gets no mail anyway, so the answer is the same
    await mailOffice(c.env).mailStop(found.ref, found.topic);
    return page(c, `หยุดส่งเรื่อง “${MAIL_TOPIC_TEXT[found.topic][0]}” แล้ว`, OPEN);
  });

  /** Only on the test servers: what would have been sent to an address. */
  app.get('/api/e2e/mail', async (c) => {
    if (c.env.E2E_FAKE_MAIL !== '1') throw fail(404, 'not_found');
    return c.json({ mails: await mailOffice(c.env).mailFake(c.req.query('to') ?? '') });
  });
}

const OPEN = '<p>เลือกเรื่องที่จะรับได้ที่ “บัญชีของฉัน”</p><p><a href="/?account=1">เปิดบัญชีของฉัน</a></p>';

/** A page without a script, for a browser that may not be signed in. Nothing somebody typed is ever in it. */
function page(c: Context<App>, title: string, inside: string, status: 200 | 404 = 200) {
  c.header(
    'Content-Security-Policy',
    "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  );
  c.header('X-Robots-Tag', 'noindex');
  return c.html(
    `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="icon" href="/icons/icon-192.png"><style>
:root{color-scheme:light dark;--bg:#f3f2ee;--card:#fff;--ink:#252a47;--soft:#5b617c;--fill:#4a4fe0}
@media(prefers-color-scheme:dark){:root{--bg:#12131c;--card:#1c1e2c;--ink:#ecedf6;--soft:#a2a6be;--fill:#5b5fe8}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;background:var(--bg);color:var(--ink);font:16px/1.6 Anuphan,"Noto Sans Thai","Leelawadee UI",Thonburi,system-ui,sans-serif}
main{width:100%;max-width:420px;padding:24px;background:var(--card);border:2px solid var(--ink);border-radius:16px;text-align:center}
img{display:block;width:56px;height:56px;margin:0 auto 12px;border-radius:12px}h1{margin:0 0 8px;font-size:20px;line-height:1.4}p{margin:8px 0;color:var(--soft)}a{color:inherit}
button{margin-top:8px;min-height:44px;padding:10px 22px;border:0;border-radius:12px;background:var(--fill);color:#fff;font:inherit;font-weight:700;cursor:pointer}
</style></head><body><main><img src="/icons/icon-192.png" alt=""><h1>${title}</h1>${inside}</main></body></html>`,
    status,
  );
}
