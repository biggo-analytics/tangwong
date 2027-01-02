import {
  FEED_EVENTS,
  type FeedHit,
  type ProviderAction,
  ProviderActionSchema,
  type ProviderData,
  parseGithubEvent,
  providerOf,
  type TeamProvider,
} from '@tangwong/protocol/team';
import * as v from 'valibot';
import { runGithub } from './team-github';
import { runTrello } from './team-trello';
import { providerJson, providerStatus, type Send } from './upstream';

// Operator configuration is deliberately separate from OAuth sign-in, Daily summaries and game reminders.
const credentials = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_=-]{8,512}$/));
const webhookSecret = v.optional(v.pipe(v.string(), v.minLength(16), v.maxLength(512)));
const write = v.optional(v.boolean());
const routeSchema = v.strictObject({
  house: v.pipe(v.string(), v.regex(/^[a-z0-9]{10}$/)),
  zone: v.pipe(v.string(), v.regex(/^(?:meet|rm[1-9]\d{0,15})$/)),
  trello: v.optional(
    v.strictObject({
      board: v.pipe(v.string(), v.regex(/^[a-f0-9]{24}$/)),
      key: credentials,
      token: credentials,
      webhookSecret,
      write,
    }),
  ),
  github: v.optional(
    v.strictObject({
      repo: v.pipe(v.string(), v.regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/(?!\.{1,2}$)[a-zA-Z0-9_.-]{1,100}$/)),
      clientId: v.pipe(v.string(), v.regex(/^[A-Za-z0-9._-]{1,100}$/)),
      installation: v.pipe(v.string(), v.regex(/^[1-9]\d{0,15}$/)),
      privateKey: v.pipe(v.string(), v.regex(/^[A-Za-z0-9+/]{100,6000}={0,2}$/)),
      webhookSecret,
      write,
    }),
  ),
  slack: v.optional(
    v.strictObject({
      channel: v.pipe(v.string(), v.regex(/^[CG][A-Z0-9]{8,24}$/)),
      token: v.pipe(v.string(), v.regex(/^xoxb-[A-Za-z0-9-]{8,512}$/)),
      teamId: v.optional(v.pipe(v.string(), v.regex(/^T[A-Z0-9]{8,24}$/))),
      signingSecret: v.optional(v.pipe(v.string(), v.minLength(16), v.maxLength(512))),
    }),
  ),
  line: v.optional(
    v.strictObject({
      to: v.pipe(v.string(), v.regex(/^[CR][a-f0-9]{32}$/)),
      token: v.pipe(v.string(), v.regex(/^[A-Za-z0-9+/.=_-]{8,2048}$/)),
    }),
  ),
});
export type TeamRoute = v.InferOutput<typeof routeSchema> & {
  /** What asks Trello. The e2e server has made-up answers here. */
  send?: Send | undefined;
};
const routes = v.pipe(v.array(routeSchema), v.maxLength(32));
/** The operator secret, or routes already merged with a room's own connections (team-connect.ts). */
export type TeamSecrets = string | TeamRoute[] | undefined;
export function configured(secret: TeamSecrets): TeamRoute[] {
  if (Array.isArray(secret)) return secret;
  if (!secret || secret.length > 65536) return [];
  try {
    const result = v.safeParse(routes, JSON.parse(secret));
    return result.success ? result.output : [];
  } catch {
    // Never log configuration, parsing exceptions or provider payloads.
    return [];
  }
}

// Only a changed room must refresh its snapshots. No tokens enter SQLite or the client.
export async function teamStamps(secret: TeamSecrets, house: string) {
  const routes = configured(secret).filter((route) => route.house === house);
  const unique = routes.filter((route) => routes.filter((r) => r.zone === route.zone).length === 1);
  return new Map(
    await Promise.all(
      unique.map(async (route) => {
        return [route.zone, await digestId(JSON.stringify(route))] as const;
      }),
    ),
  );
}

function routeFor(secret: TeamSecrets, house: string, zone: string) {
  const matches = configured(secret).filter((r) => r.house === house && r.zone === zone);
  if (matches.length === 1) return matches[0];
}

const providers: TeamProvider[] = ['trello', 'github', 'slack', 'line'];
function writable(route: TeamRoute, p: TeamProvider) {
  return p === 'trello' || p === 'github' ? route[p]?.write === true : !!route[p];
}

/** Select one operator route once. Never serialize credentials or the route. */
export function teamCapabilities(secret: TeamSecrets, house: string, zone: string) {
  const route = routeFor(secret, house, zone);
  const destinations: Partial<Record<TeamProvider, string>> = {
    ...(route?.trello && { trello: route.trello.board }),
    ...(route?.github && { github: route.github.repo }),
    ...(route?.slack && { slack: route.slack.channel }),
    ...(route?.line && { line: `${route.line.to.slice(0, 7)}…${route.line.to.slice(-5)}` }),
  };
  return {
    providers: providers.filter((p) => route?.[p]),
    writable: route ? providers.filter((p) => writable(route, p)) : [],
    destinations,
  };
}

const sent = v.object({
  ok: v.literal(true),
  channel: v.string(),
  ts: v.pipe(v.string(), v.minLength(1)),
  response_metadata: v.optional(v.object({ warnings: v.optional(v.array(v.string())) })),
});
async function sendSlack({ channel, token }: NonNullable<TeamRoute['slack']>, text: string) {
  const response = await providerJson('https://slack.com/api/chat.postMessage', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      channel,
      unfurl_links: false,
      unfurl_media: false,
      blocks: [{ type: 'section', text: { type: 'plain_text', text, emoji: false } }],
    }),
  });
  const receipt = v.parse(sent, response.data);
  return receipt.channel === channel && !receipt.response_metadata?.warnings?.includes('message_truncated');
}

async function sendLine({ to, token }: NonNullable<TeamRoute['line']>, text: string) {
  const status = await providerStatus('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Line-Retry-Key': crypto.randomUUID(),
    },
    body: JSON.stringify({ to, messages: [{ type: 'text', text }] }),
  });
  return status === 200;
}

const uncertain = 'ยังยืนยันผลไม่ได้ ตรวจปลายทางก่อนส่งซ้ำ';
/** Check publication rights synchronously before the first request and again after any preflight I/O. */
export async function runProvider(
  secret: TeamSecrets,
  house: string,
  zone: string,
  input: ProviderAction,
  canPublish: () => boolean = () => false,
): Promise<{ data?: ProviderData; url?: string } | string> {
  const result = v.safeParse(ProviderActionSchema, input);
  if (!result.success) return 'ข้อมูลที่ส่งไม่ถูกต้อง';
  const action = result.output;
  const provider = providerOf(action);
  const route = routeFor(secret, house, zone);
  if (!route?.[provider]) return 'ยังไม่ได้เชื่อมบริการนี้กับห้อง';
  const read = action.op === 'trelloSync' || action.op === 'githubSync' || action.op === 'githubCommit';
  if (!read && !writable(route, provider)) return 'อนุญาตให้อ่านเท่านั้น';
  try {
    if (!read && canPublish() !== true) return 'ไม่มีสิทธิ์ส่งข้อมูลจากห้องนี้';
    switch (action.op) {
      case 'slackSend':
        return (await sendSlack(route.slack!, action.text)) ? {} : uncertain;
      case 'lineAlert':
        return (await sendLine(route.line!, action.text)) ? {} : uncertain;
      case 'githubSync':
      case 'githubCommit':
      case 'githubCreate':
        return await runGithub(route.github!, action, canPublish);
      default:
        return await runTrello({ ...route.trello!, send: route.send }, action, canPublish);
    }
  } catch {
    return read ? 'โหลดข้อมูลไม่สำเร็จ ตรวจสิทธิ์ ขนาดข้อมูล และการเชื่อมต่อ' : uncertain;
  }
}

const utf8 = new TextEncoder();
export async function digestId(text: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(text)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}
const hexSignature = (hex: string) => Uint8Array.from(hex.match(/../g)!, (pair) => Number.parseInt(pair, 16));
const oversized = (body: string) => body.length > 65536 || utf8.encode(body).length > 65536;

const shortcut = v.object({
  type: v.literal('message_action'),
  callback_id: v.literal('tangwong_team_task'),
  team: v.object({ id: v.string(), domain: v.pipe(v.string(), v.regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/)) }),
  channel: v.object({ id: v.string() }),
  message: v.object({ type: v.literal('message'), ts: v.pipe(v.string(), v.regex(/^[0-9]{10}\.[0-9]{6}$/)) }),
});

/** A message shortcut proposes a link for review. Drop message text, user, files, response URL and trigger. */
export async function verifySlackShortcut(
  secret: string | undefined,
  headers: Headers,
  body: string,
): Promise<{ house: string; zone: string; id: string; url: string } | null> {
  const ts = headers.get('x-slack-request-timestamp');
  const signature = headers.get('x-slack-signature');
  if (
    !secret ||
    oversized(body) ||
    headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/x-www-form-urlencoded' ||
    !ts ||
    !/^\d{10}$/.test(ts) ||
    Math.abs(Math.floor(Date.now() / 1000) - Number(ts)) > 300 ||
    !signature ||
    !/^v0=[0-9a-f]{64}$/.test(signature)
  )
    return null;
  try {
    const payloads = new URLSearchParams(body).getAll('payload');
    if (payloads.length !== 1) return null;
    // Select a unique signing key from bounded fields before verifying the untouched request bytes.
    const { team, channel, message } = v.parse(shortcut, JSON.parse(payloads[0]!));
    const entries = configured(secret);
    const matches = entries.filter((r) => r.slack?.teamId === team.id && r.slack.channel === channel.id);
    if (matches.length !== 1 || !matches[0]?.slack?.signingSecret) return null;
    const { house, zone } = matches[0];
    if (entries.filter((r) => r.house === house && r.zone === zone).length !== 1) return null;
    const key = await crypto.subtle.importKey(
      'raw',
      utf8.encode(matches[0].slack.signingSecret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    if (!(await crypto.subtle.verify('HMAC', key, hexSignature(signature.slice(3)), utf8.encode(`v0:${ts}:${body}`))))
      return null;
    const url = `https://${team.domain}.slack.com/archives/${channel.id}/p${message.ts.replace('.', '')}`;
    return { house, zone, id: await digestId(`${team.id}/${channel.id}/${message.ts}`), url };
  } catch {
    return null;
  }
}

const githubEvents = new Set([
  ...FEED_EVENTS,
  'issues',
  'pull_request',
  'pull_request_review',
  'check_run',
  'check_suite',
  'status',
  'deployment',
  'deployment_status',
  'push',
]);
const githubBody = v.object({
  repository: v.object({ full_name: v.string() }),
  installation: v.object({ id: v.pipe(v.number(), v.safeInteger()) }),
});
const trelloBody = v.object({
  model: v.object({ id: v.string() }),
  action: v.object({ id: v.pipe(v.string(), v.regex(/^[a-f0-9]{24}$/)) }),
});
type Hook = { house: string; zone: string; provider: 'trello' | 'github'; id: string; feed?: FeedHit };

/** Shared by the per-room hook and the GitHub App's one webhook (team-routes.ts). */
export async function verifyGithubDelivery(secret: string, headers: Headers, body: string) {
  const sig = headers.get('x-hub-signature-256');
  if (oversized(body) || !sig || !/^sha256=[a-f0-9]{64}$/.test(sig)) return null;
  if (!githubEvents.has(headers.get('x-github-event') ?? '')) return null;
  try {
    const key = await crypto.subtle.importKey('raw', utf8.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
      'verify',
    ]);
    if (!(await crypto.subtle.verify('HMAC', key, hexSignature(sig.slice(7)), utf8.encode(body)))) return null;
    const json: unknown = JSON.parse(body);
    const payload = v.parse(githubBody, json);
    const feed = parseGithubEvent(headers.get('x-github-event') ?? '', json);
    // Delivery headers are not signed. Deduplicate by the authenticated body instead.
    return {
      installation: String(payload.installation.id),
      repo: payload.repository.full_name.toLowerCase(),
      id: await digestId(body),
      ...(feed ? { feed } : {}),
    };
  } catch {
    return null;
  }
}

/** A verified hook invalidates a snapshot and can carry a bounded, non-actionable GitHub card. */
export async function verifyTeamHook(
  secret: string | undefined,
  url: string,
  headers: Headers,
  body: string,
): Promise<Hook | null> {
  if (!secret || oversized(body)) return null;
  try {
    const path = new URL(url).pathname;
    const match = /^\/api\/team\/hooks\/(trello|github)\/([a-z0-9]{10})\/(meet|rm[1-9]\d*)$/.exec(path);
    if (!match) return null;
    const provider = match[1] === 'trello' ? 'trello' : 'github';
    const house = match[2]!;
    const zone = match[3]!;
    const config = routeFor(secret, house, zone)?.[provider];
    if (!config?.webhookSecret) return null;
    if ('board' in config) {
      const key = await crypto.subtle.importKey(
        'raw',
        utf8.encode(config.webhookSecret),
        { name: 'HMAC', hash: 'SHA-1' },
        false,
        ['verify'],
      );
      const sig = headers.get('x-trello-webhook');
      if (!sig || !/^[a-zA-Z0-9+/]{27}=$/.test(sig)) return null;
      const raw = Uint8Array.from(atob(sig), (c) => c.charCodeAt(0));
      if (!(await crypto.subtle.verify('HMAC', key, raw, utf8.encode(body + url)))) return null;
      const payload = v.parse(trelloBody, JSON.parse(body));
      return payload.model.id === config.board ? { house, zone, provider, id: payload.action.id } : null;
    }
    const event = await verifyGithubDelivery(config.webhookSecret, headers, body);
    if (!event || event.repo !== config.repo.toLowerCase() || event.installation !== config.installation) return null;
    return { house, zone, provider, id: event.id, ...(event.feed ? { feed: event.feed } : {}) };
  } catch {
    return null;
  }
}
