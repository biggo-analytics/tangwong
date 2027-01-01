import type { ProviderAction } from '@tangwong/protocol/team';
import { afterEach, expect, it, vi } from 'vitest';
import { fromB64url } from '../src/auth';
import { runProvider, teamCapabilities, verifySlackShortcut, verifyTeamHook } from '../src/team-integrations';

const house = 'abcdefgh12';
const zone = 'rm2';
const board = 'a'.repeat(24);
const card = 'b'.repeat(24);
const list = 'c'.repeat(24);
const item = 'd'.repeat(24);
const member = 'e'.repeat(24);
const other = 'f'.repeat(24);
const repo = 'sample-org/sample-repo';
const trello = {
  board,
  key: crypto.randomUUID(),
  token: crypto.randomUUID(),
  webhookSecret: crypto.randomUUID(),
  write: true,
};
const github = {
  repo,
  clientId: 'test-app',
  installation: '123',
  privateKey: 'X'.repeat(256),
  webhookSecret: crypto.randomUUID(),
  write: true,
};
const slack = { channel: 'C00000001', token: `xoxb-${crypto.randomUUID()}` };
const line = { to: `C${'a'.repeat(32)}`, token: crypto.randomUUID() };
const route = { house, zone, trello, github, slack, line };
const secret = JSON.stringify([route]);
const run = (action: ProviderAction, config = secret) => runProvider(config, house, zone, action, () => true);
const mock = () => vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('unexpected request'));
const body = (init?: RequestInit) => JSON.parse(String(init?.body));
const utf8 = new TextEncoder();
const base64 = (a: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(a)));
const at = '2026-01-01T00:00:00Z';
const receipt = { id: card, shortLink: 'AbCd1234', idBoard: board, idList: list };
const oneCard = { ...receipt, name: 'รายการงาน', idMembers: [member], due: at };
const snapshot = {
  id: board,
  shortLink: 'BcDe1234',
  name: 'โครงการ',
  closed: false,
  lists: [{ id: list, idBoard: board, name: 'งานเปิด' }],
  cards: [oneCard],
  members: [{ id: member, username: 'demo' }],
  checklists: [{ idBoard: board, idCard: card, checkItems: [{ id: item, state: 'incomplete', name: 'ทบทวน' }] }],
};
afterEach(() => {
  vi.restoreAllMocks();
});

it('scopes all services to one operator route and fails closed on invalid or ambiguous configuration', async () => {
  const fetch = mock();
  for (const config of [
    undefined,
    '{',
    'null',
    '{}',
    'a'.repeat(65537),
    JSON.stringify([route, route]),
    JSON.stringify([{ ...route, github: { ...github, repo: 'org/..' } }]),
  ])
    expect(teamCapabilities(config, house, zone).providers).toEqual([]);
  expect(teamCapabilities(secret, house, zone).providers).toEqual(['trello', 'github', 'slack', 'line']);
  expect(teamCapabilities(secret, house, zone).writable).toEqual(['trello', 'github', 'slack', 'line']);
  expect(teamCapabilities(secret, house, zone).destinations).toEqual({
    trello: board,
    github: repo,
    slack: slack.channel,
    line: `${line.to.slice(0, 7)}…aaaaa`,
  });
  expect(teamCapabilities(secret, house, 'meet').destinations).toEqual({});
  expect(teamCapabilities(secret, 'otherhouse', zone).writable).toEqual([]);
  expect(await runProvider(secret, house, 'meet', { op: 'slackSend', text: 'review' })).toContain('ยังไม่ได้เชื่อม');
  const readOnly = JSON.stringify([
    { house, zone, trello: { ...trello, write: undefined }, github: { ...github, write: false } },
  ]);
  expect(teamCapabilities(readOnly, house, zone).writable).toEqual([]);
  expect(await run({ op: 'trelloMove', card, list }, readOnly)).toContain('อ่านเท่านั้น');
  expect(await run({ op: 'githubCreate', title: 'test', body: '' }, readOnly)).toContain('อ่านเท่านั้น');
  for (const invalid of [
    { op: 'slackSend', channel: 'other', text: 'review' },
    { op: 'lineAlert', text: ' '.repeat(10) },
    { op: 'trelloCreate', list, title: 'x', due: '2026-02-30' },
    { op: 'trelloMove', card, list: '../x' },
    { op: 'githubCreate', title: 'x', body: 'x'.repeat(2001) },
    { op: 'trelloSync', url: 'https://else.invalid' },
  ])
    expect(await run(invalid as ProviderAction)).toContain('ไม่ถูกต้อง');
  expect(fetch).not.toHaveBeenCalled();
});

it('requests a board and builds canonical URLs, omitting descriptions, provider URLs, IDs of people and secrets', async () => {
  const fetch = mock().mockResolvedValueOnce(
    Response.json({ ...snapshot, desc: 'private description', url: 'https://else.invalid' }),
  );
  const value = await runProvider(secret, house, zone, { op: 'trelloSync' });
  expect(value).toEqual({
    data: {
      trello: {
        name: snapshot.name,
        url: 'https://trello.com/b/BcDe1234',
        lists: [{ id: list, name: 'งานเปิด' }],
        limited: false,
        cardsLimited: false,
        cards: [
          {
            id: card,
            list,
            title: 'รายการงาน',
            url: 'https://trello.com/c/AbCd1234',
            due: at,
            members: ['demo'],
            checks: [{ id: item, title: 'ทบทวน', done: false }],
          },
        ],
      },
    },
  });
  const [url, init] = fetch.mock.calls[0]!;
  expect(String(url)).toMatch(new RegExp(`^https://api\\.trello\\.com/1/boards/${board}\\?`));
  for (const s of [trello.key, trello.token]) expect(String(url)).not.toContain(s);
  const request = new Request(url, init);
  expect(request.redirect).toBe('manual');
  expect(request.headers.get('authorization')).toBe(
    `OAuth oauth_consumer_key="${trello.key}", oauth_token="${trello.token}"`,
  );
});

it('marks bounded or partially visible snapshots, rejects mixed boards and oversized provider bodies', async () => {
  const expanded = {
    ...snapshot,
    cards: [
      { ...oneCard, idList: other },
      ...Array.from({ length: 101 }, () => ({ ...oneCard, due: null, idMembers: [other] })),
    ],
    checklists: [
      {
        ...snapshot.checklists[0],
        checkItems: Array.from({ length: 21 }, () => ({ id: item, state: 'complete', name: 'x'.repeat(140) })),
      },
    ],
  };
  mock()
    .mockResolvedValueOnce(Response.json(expanded))
    .mockResolvedValueOnce(Response.json({ ...snapshot, cards: [{ ...oneCard, idBoard: other }] }))
    .mockResolvedValueOnce(Response.json({ ...snapshot, extra: 'x'.repeat(1024 * 1024) }));
  const value = await run({ op: 'trelloSync' });
  if (typeof value === 'string') throw new Error(value);
  expect(value.data?.trello?.limited).toBe(true);
  expect(value.data?.trello?.cardsLimited).toBe(true);
  expect(value.data?.trello?.cards[0]?.checks).toHaveLength(20);
  expect(value.data?.trello?.cards[0]?.members).toEqual([]);
  expect(utf8.encode(JSON.stringify(value)).length).toBeLessThan(100 * 1024);
  expect(await run({ op: 'trelloSync' })).toContain('ไม่ตรง');
  expect(await run({ op: 'trelloSync' })).toContain('โหลดข้อมูลไม่สำเร็จ');
});

it('keeps the cards that are still due when a board is too big to show whole', async () => {
  // every third card has a day, and every second one of those is ticked off
  const cards = Array.from({ length: 150 }, (_, i) => ({
    ...{ ...oneCard, id: i.toString(16).padStart(24, '0'), idMembers: [], name: `การ์ด ${i}` },
    ...{ due: i % 3 ? null : at, dueComplete: i % 6 === 3 },
  }));
  // a board of this size is well over what the answers of the other services may have
  mock().mockResolvedValueOnce(Response.json({ ...snapshot, cards, checklists: [], extra: 'x'.repeat(500_000) }));
  const value = await run({ op: 'trelloSync' });
  if (typeof value === 'string') throw new Error(value);
  const shown = value.data!.trello!;
  expect([shown.cards.length, shown.cardsLimited]).toEqual([100, true]);
  expect(shown.cards.filter((c) => c.due && !c.done)).toHaveLength(25);
  expect(shown.cards.filter((c) => c.due && c.done)).toHaveLength(25);
  // in the order that they have on the board
  const order = shown.cards.map((c) => Number.parseInt(c.id, 16));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(shown.cards.find((c) => c.title === 'การ์ด 147')).toMatchObject({ due: at, done: true });
});

it('checks board, card, list and item membership on every write, even without a cached snapshot', async () => {
  const fetch = mock().mockImplementation(async () => Response.json(snapshot));
  expect(await run({ op: 'trelloCreate', title: 'การ์ด', list: other })).toContain('ไม่พบรายการ');
  expect(await run({ op: 'trelloMove', card: other, list })).toContain('ไม่พบการ์ด');
  expect(await run({ op: 'trelloCheck', card, item: other, done: true })).toContain('ไม่พบข้อ');
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
});

it('only submits approved Trello changes to the bound board and checks acknowledgments', async () => {
  const fetch = mock();
  const prepare = (response: object) =>
    fetch.mockResolvedValueOnce(Response.json(snapshot)).mockResolvedValueOnce(Response.json(response));
  prepare(receipt);
  expect(await run({ op: 'trelloCreate', list, title: 'ลอง', due: '2026-01-02' })).toEqual({
    url: 'https://trello.com/c/AbCd1234',
  });
  expect(body(fetch.mock.calls[1]![1])).toEqual({ idList: list, name: 'ลอง', due: '2026-01-02T17:00:00+07:00' });
  prepare(receipt);
  await run({ op: 'trelloCreate', list, title: 'ลอง' });
  expect(body(fetch.mock.calls[3]![1])).toEqual({ idList: list, name: 'ลอง' });
  prepare(receipt);
  expect(await run({ op: 'trelloMove', list, card })).toEqual({ url: 'https://trello.com/c/AbCd1234' });
  expect(fetch.mock.calls[5]![0]).toBe(`https://api.trello.com/1/cards/${card}`);
  expect(body(fetch.mock.calls[5]![1])).toEqual({ idList: list });
  prepare({ id: item, state: 'complete' });
  expect(await run({ op: 'trelloCheck', card, item, done: true })).toEqual({});
  expect(fetch.mock.calls[7]![0]).toBe(`https://api.trello.com/1/cards/${card}/checkItem/${item}`);
  expect(body(fetch.mock.calls[7]![1])).toEqual({ state: 'complete' });
  prepare({ id: item, state: 'complete' });
  expect(await run({ op: 'trelloCheck', card, item, done: false })).toContain('ตรวจปลายทาง');
  prepare({ ...receipt, id: other });
  expect(await run({ op: 'trelloMove', card, list })).toContain('ตรวจปลายทาง');
  expect(fetch).toHaveBeenCalledTimes(12);
});

it('sends explicit Slack and LINE text, rejects redirections and mismatched or unknown receipts without retries', async () => {
  const text = 'ตรวจแล้ว <!channel> <https://else.invalid>';
  const fetch = mock()
    .mockResolvedValueOnce(Response.json({ ok: true, ts: '1.11', channel: slack.channel }))
    .mockResolvedValueOnce(new Response('{}'))
    .mockResolvedValueOnce(Response.json({ ok: true, ts: '1.11', channel: 'other' }))
    .mockResolvedValueOnce(Response.redirect('https://else.invalid', 307))
    .mockRejectedValueOnce(new Error(slack.token));
  expect(await run({ op: 'slackSend', text })).toEqual({});
  expect(await run({ op: 'lineAlert', text })).toEqual({});
  const [slackRequest, lineRequest] = fetch.mock.calls;
  expect(slackRequest![0]).toBe('https://slack.com/api/chat.postMessage');
  expect(body(slackRequest![1])).toEqual({
    channel: slack.channel,
    blocks: [{ type: 'section', text: { type: 'plain_text', text, emoji: false } }],
    unfurl_links: false,
    unfurl_media: false,
  });
  expect(lineRequest![0]).toBe('https://api.line.me/v2/bot/message/push');
  expect(body(lineRequest![1])).toEqual({ to: line.to, messages: [{ type: 'text', text }] });
  expect(new Headers(lineRequest![1]?.headers).get('X-Line-Retry-Key')).toHaveLength(36);
  for (const op of ['slackSend', 'lineAlert', 'slackSend'] as const) {
    const value = await run({ op, text });
    expect(value).toContain('ตรวจปลายทาง');
    expect(value).not.toContain(slack.token);
  }
  expect(fetch).toHaveBeenCalledTimes(5);
  expect(fetch.mock.calls.every(([, init]) => init?.redirect === 'manual' && !!init.signal)).toBe(true);
});

// Use a fresh in-memory private key. Verify the actual JWT with its public half.
async function app() {
  const keys = (await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const privateKey = base64((await crypto.subtle.exportKey('pkcs8', keys.privateKey)) as ArrayBuffer);
  return { publicKey: keys.publicKey, config: JSON.stringify([{ house, zone, github: { ...github, privateKey } }]) };
}
const grant = { token: crypto.randomUUID(), repositories: [{ full_name: repo }] };

it('requires explicit permission for every write and stops if revoked during board or installation lookup', async () => {
  const { config } = await app();
  const changes: ProviderAction[] = [
    { op: 'trelloCreate', title: 'การ์ด', list },
    { op: 'trelloMove', list, card },
    { op: 'trelloCheck', card, item, done: true },
    { op: 'githubCreate', title: 'งานใหม่', body: '' },
  ];
  const fetch = mock();
  for (const action of [...changes, { op: 'slackSend', text: 'งาน' }, { op: 'lineAlert', text: 'งาน' }] as const) {
    expect(await runProvider(secret, house, zone, action)).toContain('ไม่มีสิทธิ์');
  }
  expect(fetch).not.toHaveBeenCalled();
  for (const action of changes) {
    const github = action.op === 'githubCreate';
    let authorized = true;
    fetch.mockClear().mockImplementationOnce(async () => {
      authorized = false;
      return Response.json(github ? grant : snapshot);
    });
    expect(await runProvider(github ? config : secret, house, zone, action, () => authorized)).toContain('ไม่มีสิทธิ์');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toContain(github ? '/access_tokens' : '/boards/');
  }
});

const page = (nodes: unknown[], hasNextPage = false) => ({ nodes, pageInfo: { hasNextPage } });
const sha = 'a'.repeat(40);
const firstPull = {
  number: 2,
  title: 'ปรับระบบ',
  state: 'OPEN',
  isDraft: false,
  createdAt: at,
  mergedAt: null,
  author: { login: 'author' },
  headRefOid: sha,
  reviewDecision: 'REVIEW_REQUIRED',
  reviewRequests: page([
    { requestedReviewer: { login: 'reviewer' } },
    { requestedReviewer: {} },
    { requestedReviewer: null },
  ]),
  commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] },
};
const repository = {
  nameWithOwner: repo,
  issues: page([
    { title: 'งาน', number: 1, assignees: page([{ login: 'demo' }]), body: 'omitted', url: 'https://else.invalid' },
  ]),
  pullRequests: page([
    firstPull,
    { ...firstPull, number: 3, state: 'MERGED', mergedAt: at, reviewDecision: 'APPROVED' },
    {
      ...firstPull,
      number: 4,
      state: 'CLOSED',
      author: null,
      reviewDecision: 'CHANGES_REQUESTED',
      reviewRequests: null,
      commits: { nodes: [] },
    },
    { ...firstPull, number: 5, isDraft: true, reviewDecision: null },
  ]),
  deployments: page(
    ['QUEUED', 'IN_PROGRESS', 'PENDING', 'FAILURE', 'ERROR', 'INACTIVE'].map((state) => ({
      environment: 'dev',
      commitOid: sha,
      latestStatus: { state },
    })),
  ),
};

it('mints only repository-level read access and projects the GitHub review queue, checks and deployments separately', async () => {
  const { publicKey, config } = await app();
  const fetch = mock()
    .mockResolvedValueOnce(Response.json(grant))
    .mockResolvedValueOnce(Response.json({ data: { repository } }));
  const value = await run({ op: 'githubSync' }, config);
  const [tokenRequest, read] = fetch.mock.calls;
  expect(tokenRequest![0]).toBe('https://api.github.com/app/installations/123/access_tokens');
  const request = new Request(...tokenRequest!);
  const auth = request.headers.get('authorization')!;
  const [header, payload, signature] = auth.slice('Bearer '.length).split('.');
  expect(
    await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      publicKey,
      fromB64url(signature!),
      utf8.encode(`${header}.${payload}`),
    ),
  ).toBe(true);
  const claims = JSON.parse(new TextDecoder().decode(fromB64url(payload!)));
  expect(claims.iss).toBe(github.clientId);
  expect(claims.exp - claims.iat).toBeLessThanOrEqual(600);
  expect(body(tokenRequest![1])).toEqual({
    repositories: ['sample-repo'],
    permissions: {
      contents: 'read',
      issues: 'read',
      pull_requests: 'read',
      checks: 'read',
      statuses: 'read',
      deployments: 'read',
    },
  });
  expect(read![0]).toBe('https://api.github.com/graphql');
  expect(new Headers(read![1]!.headers).get('authorization')).toBe(`Bearer ${grant.token}`);
  const { query, variables } = body(read![1]);
  expect(query).toContain('requestedReviewer');
  expect(query).toContain('statusCheckRollup');
  expect(query).not.toMatch(/body|email|comments|mutation/);
  expect(variables).toEqual({ owner: 'sample-org', name: 'sample-repo' });
  if (typeof value === 'string') throw new Error(value);
  const data = value.data!.github!;
  expect(data.limited).toBe(false);
  expect(data.issuesLimited).toBe(false);
  expect(data.issues).toEqual([
    { number: 1, title: 'งาน', url: `https://github.com/${repo}/issues/1`, state: 'เปิด', assignees: ['demo'] },
  ]);
  expect(data.pulls[0]).toEqual({
    number: 2,
    title: 'ปรับระบบ',
    url: `https://github.com/${repo}/pull/2`,
    state: 'เปิด',
    review: 'รอรีวิว',
    author: 'author',
    checks: 'สำเร็จ',
    requestedReviewers: ['reviewer'],
    createdAt: at,
    sha,
  });
  expect(data.pulls[1]).toMatchObject({ state: 'รวมแล้ว', mergedAt: at, review: 'อนุมัติแล้ว' });
  expect(data.pulls[2]).toMatchObject({ checks: 'ยังไม่มีข้อมูล', review: 'ขอให้แก้ไข', state: 'ปิด' });
  expect(data.pulls[3]?.state).toBe('ร่าง');
  expect(data.deployments[3]).toEqual({ environment: 'dev', state: 'ไม่ผ่าน', sha });
  expect(JSON.stringify(data)).not.toContain(grant.token);
});

it('requests only issue-writing permission and never follows a returned provider URL', async () => {
  const { config } = await app();
  const fetch = mock()
    .mockResolvedValueOnce(Response.json(grant))
    .mockResolvedValueOnce(
      Response.json(
        {
          number: 12,
          repository_url: `https://api.github.com/repos/${repo}`,
          html_url: 'https://else.invalid',
        },
        { status: 201 },
      ),
    )
    .mockResolvedValueOnce(Response.json(grant))
    .mockResolvedValueOnce(
      Response.json(
        {
          number: 12,
          repository_url: 'https://else.invalid',
        },
        { status: 201 },
      ),
    );
  const action = { op: 'githubCreate', title: 'งานใหม่', body: 'รายละเอียด' } as const;
  expect(await run(action, config)).toEqual({ url: `https://github.com/${repo}/issues/12` });
  expect(body(fetch.mock.calls[0]![1])).toEqual({ repositories: ['sample-repo'], permissions: { issues: 'write' } });
  expect(fetch.mock.calls[1]![0]).toBe(`https://api.github.com/repos/${repo}/issues`);
  expect(body(fetch.mock.calls[1]![1])).toEqual({ title: action.title, body: action.body });
  expect(await run(action, config)).toContain('ตรวจปลายทาง');
  expect(fetch).toHaveBeenCalledTimes(4);
});

it('rejects unscoped grants, partial GraphQL errors and wrong repository snapshots', async () => {
  const { config } = await app();
  const fetch = mock()
    .mockResolvedValueOnce(Response.json({ ...grant, repositories: [{ full_name: 'other/repo' }] }))
    .mockResolvedValueOnce(Response.json(grant))
    .mockResolvedValueOnce(Response.json({ data: { repository }, errors: [{ message: grant.token }] }))
    .mockResolvedValueOnce(Response.json(grant))
    .mockResolvedValueOnce(Response.json({ data: { repository: { ...repository, nameWithOwner: 'other/repo' } } }));
  for (const text of ['โหลดข้อมูลไม่สำเร็จ', 'โหลดข้อมูลไม่สำเร็จ', 'ไม่ตรง']) {
    const value = await run({ op: 'githubSync' }, config);
    expect(value).toContain(text);
    expect(value).not.toContain(grant.token);
  }
  expect(fetch).toHaveBeenCalledTimes(5);
});

async function hookHeaders(provider: 'trello' | 'github', text: string) {
  const hash = provider === 'trello' ? 'SHA-1' : 'SHA-256';
  const key = await crypto.subtle.importKey(
    'raw',
    utf8.encode(route[provider].webhookSecret),
    { name: 'HMAC', hash },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, utf8.encode(text));
  if (provider === 'trello') return new Headers({ 'x-trello-webhook': base64(sig) });
  const hex = Array.from(new Uint8Array(sig), (x) => x.toString(16).padStart(2, '0')).join('');
  return new Headers({ 'x-hub-signature-256': `sha256=${hex}`, 'x-github-event': 'pull_request' });
}
const hook = (provider: string) => `https://example.invalid/api/team/hooks/${provider}/${house}/${zone}`;
it('checks the exact Trello callback URL, raw body and model and returns only an invalidation ID', async () => {
  const url = hook('trello');
  const text = JSON.stringify({ model: { id: board }, action: { id: item, name: 'ไม่ส่งต่อ' } });
  const headers = await hookHeaders('trello', text + url);
  expect(await verifyTeamHook(secret, url, headers, text)).toEqual({ house, zone, provider: 'trello', id: item });
  expect(await verifyTeamHook(secret, `${url}?unsent`, headers, text)).toBeNull();
  expect(await verifyTeamHook(secret, url, headers, `${text} `)).toBeNull();
  expect(await verifyTeamHook(secret, url, new Headers(), text)).toBeNull();
  const invalid = text.replace(board, other);
  expect(await verifyTeamHook(secret, url, await hookHeaders('trello', invalid + url), invalid)).toBeNull();
});

it('rejects invalid webhook signatures, payloads, routes, event types and mismatched installation or repository', async () => {
  const url = hook('github');
  const text = JSON.stringify({ repository: { full_name: repo }, installation: { id: 123 }, details: 'ทดสอบ' });
  const headers = await hookHeaders('github', text);
  const value = await verifyTeamHook(secret, url, headers, text);
  expect(value).toEqual({ house, zone, provider: 'github', id: expect.stringMatching(/^[a-f0-9]{64}$/) });
  headers.set('x-github-delivery', crypto.randomUUID());
  expect(await verifyTeamHook(secret, url, headers, text)).toEqual(value);
  for (const data of [text.replace(repo, 'other/repo'), text.replace('123', '456'), '{']) {
    expect(await verifyTeamHook(secret, url, await hookHeaders('github', data), data)).toBeNull();
  }
  for (const data of [`${text} `, 'x'.repeat(65537), 'ก'.repeat(30000)])
    expect(await verifyTeamHook(secret, url, headers, data)).toBeNull();
  expect(await verifyTeamHook(secret, hook('unknown'), headers, text)).toBeNull();
  expect(await verifyTeamHook(secret, url.replace(zone, 'rm3'), headers, text)).toBeNull();
  expect(await verifyTeamHook(secret, url, new Headers(), text)).toBeNull();
  headers.set('x-github-event', 'unsupported');
  expect(await verifyTeamHook(secret, url, headers, text)).toBeNull();
});

const signingSecret = crypto.randomUUID();
const teamId = 'T00000001';
const linked = { ...route, slack: { ...slack, signingSecret, teamId } };
const shortcuts = JSON.stringify([linked]);
const action = {
  type: 'message_action',
  callback_id: 'tangwong_team_task',
  team: { id: teamId, domain: 'test-room' },
  channel: { id: slack.channel },
  message: { type: 'message', ts: '1700000000.000123', text: 'ทบทวนใน Slack เท่านั้น', permalink: 'https://else.invalid' },
  user: { id: 'ignored' },
  response_url: 'https://else.invalid',
};
const form = (payload: object) => new URLSearchParams({ payload: JSON.stringify(payload) }).toString();
async function signedShortcut(data: string, offset = 0) {
  const ts = String(Math.floor(Date.now() / 1000) + offset);
  const key = await crypto.subtle.importKey(
    'raw',
    utf8.encode(signingSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, utf8.encode(`v0:${ts}:${data}`));
  const signature = Array.from(new Uint8Array(mac), (x) => x.toString(16).padStart(2, '0')).join('');
  return new Headers({
    'Content-Type': 'application/x-www-form-urlencoded; charset=utf-8',
    'X-Slack-Request-Timestamp': ts,
    'X-Slack-Signature': `v0=${signature}`,
  });
}

it('turns an authenticated Slack message shortcut into only its permalink and routing metadata', async () => {
  const fetch = mock();
  const data = form(action);
  const headers = await signedShortcut(data);
  const link = await verifySlackShortcut(shortcuts, headers, data);
  expect(link).toEqual({
    house,
    zone,
    id: expect.stringMatching(/^[a-f0-9]{64}$/),
    url: `https://test-room.slack.com/archives/${slack.channel}/p1700000000000123`,
  });
  const edited = form({ ...action, message: { ...action.message, text: 'edited' } });
  expect(await verifySlackShortcut(shortcuts, await signedShortcut(edited), edited)).toEqual(link);
  expect(fetch).not.toHaveBeenCalled();
});

it('rejects forged, stale or ambiguous Slack shortcuts and malformed destinations', async () => {
  const data = form(action);
  const headers = await signedShortcut(data);
  for (const cfg of [
    undefined,
    secret,
    JSON.stringify([linked, { ...linked, zone: 'meet' }]),
    JSON.stringify([linked, route]),
  ])
    expect(await verifySlackShortcut(cfg, headers, data)).toBeNull();
  for (const wrong of [
    new Headers(),
    await signedShortcut(data, -360),
    await signedShortcut(data, 360),
    await signedShortcut(`${data} `),
  ])
    expect(await verifySlackShortcut(shortcuts, wrong, data)).toBeNull();
  for (const text of [
    'payload=%7B',
    `${data}&${data}`,
    'a'.repeat(66000),
    form({ ...action, type: 'shortcut' }),
    form({ ...action, callback_id: 'unknown' }),
    form({ ...action, team: { id: teamId, domain: 'example.invalid/path' } }),
    form({ ...action, team: { ...action.team, id: 'T00000002' } }),
    form({ ...action, channel: { id: 'D00000001' } }),
    form({ ...action, message: { ...action.message, ts: '../x' } }),
  ])
    expect(await verifySlackShortcut(shortcuts, await signedShortcut(text), text)).toBeNull();
});

it('distinguishes partial metadata from missing cards and open issue pagination', async () => {
  const { config } = await app();
  const fetch = mock().mockResolvedValueOnce(Response.json({ ...snapshot, members: [] }));
  expect(await run({ op: 'trelloSync' })).toMatchObject({ data: { trello: { limited: true, cardsLimited: false } } });
  for (const issuesLimited of [false, true]) {
    const truncated = {
      ...repository,
      issues: page(repository.issues.nodes, issuesLimited),
      deployments: page(repository.deployments.nodes, true),
      pullRequests: page(repository.pullRequests.nodes, true),
    };
    fetch
      .mockResolvedValueOnce(Response.json(grant))
      .mockResolvedValueOnce(Response.json({ data: { repository: truncated } }));
    expect(await run({ op: 'githubSync' }, config)).toMatchObject({
      data: { github: { limited: true, issuesLimited } },
    });
  }
});

it('lists the default branch commits without e-mail addresses and loads the files of one listed commit', async () => {
  const { config } = await app();
  const withHistory = {
    ...repository,
    defaultBranchRef: {
      name: 'main',
      target: {
        history: page([
          {
            oid: sha,
            messageHeadline: 'Add commit tab\n\nlong body',
            committedDate: at,
            author: { name: 'Some Person', user: { login: 'demo' }, email: 'x@example.invalid' },
            associatedPullRequests: { nodes: [{ number: 7 }] },
          },
          { oid: 'b'.repeat(40), messageHeadline: 'No login', committedDate: at, author: { name: 'Plain' } },
        ]),
      },
    },
  };
  const sync = () =>
    mock()
      .mockResolvedValueOnce(Response.json(grant))
      .mockResolvedValueOnce(Response.json({ data: { repository: withHistory } }));
  sync();
  const listed = await run({ op: 'githubSync' }, config);
  expect(listed).toMatchObject({
    data: {
      github: {
        branch: 'main',
        commits: [
          { sha, title: 'Add commit tab long body', author: 'demo', at, pr: 7 },
          { sha: 'b'.repeat(40), title: 'No login', author: 'Plain' },
        ],
      },
    },
  });
  expect(JSON.stringify(listed)).not.toContain('example.invalid');
  vi.restoreAllMocks();
  const fetch = mock()
    .mockResolvedValueOnce(Response.json(grant))
    .mockResolvedValueOnce(Response.json({ data: { repository: withHistory } }))
    .mockResolvedValueOnce(
      Response.json({
        sha,
        stats: { additions: 12, deletions: 3 },
        files: [{ filename: 'a/b.ts', additions: 12, deletions: 3, patch: 'omitted' }],
      }),
    );
  const detail = await run({ op: 'githubCommit', sha }, config);
  expect(detail).toMatchObject({
    data: {
      github: {
        commitFiles: { sha, additions: 12, deletions: 3, total: 1, files: [{ name: 'a/b.ts', add: 12, del: 3 }] },
      },
    },
  });
  expect(JSON.stringify(detail)).not.toContain('omitted');
  expect(String(fetch.mock.calls[2]![0])).toBe(`https://api.github.com/repos/${repo}/commits/${sha}`);
  expect(fetch.mock.calls[2]![1]?.method).toBeUndefined();
  // a sha that the list does not show is never requested
  vi.restoreAllMocks();
  const other = mock()
    .mockResolvedValueOnce(Response.json(grant))
    .mockResolvedValueOnce(Response.json({ data: { repository: withHistory } }));
  const unlisted = await run({ op: 'githubCommit', sha: 'c'.repeat(40) }, config);
  expect(unlisted).toMatchObject({ data: { github: { branch: 'main' } } });
  expect(JSON.stringify(unlisted)).not.toContain('commitFiles');
  expect(other).toHaveBeenCalledTimes(2);
  // an e-mail address in the git author name is never kept
  vi.restoreAllMocks();
  mock()
    .mockResolvedValueOnce(Response.json(grant))
    .mockResolvedValueOnce(
      Response.json({
        data: {
          repository: {
            ...withHistory,
            defaultBranchRef: {
              name: 'main',
              target: {
                history: page([{ oid: sha, messageHeadline: 't', committedDate: at, author: { name: 'a@b.invalid' } }]),
              },
            },
          },
        },
      }),
    );
  const mail = await run({ op: 'githubSync' }, config);
  expect(JSON.stringify(mail)).not.toContain('b.invalid');
});

it('edits and archives a Trello card on the bound board only, and never deletes', async () => {
  const fetch = mock();
  const prepare = (response: object) =>
    fetch.mockResolvedValueOnce(Response.json(snapshot)).mockResolvedValueOnce(Response.json(response));
  prepare({ ...receipt, closed: false });
  expect(await run({ op: 'trelloEdit', card, title: 'ชื่อใหม่', desc: 'รายละเอียด', list, due: '2026-02-03' })).toEqual({
    url: 'https://trello.com/c/AbCd1234',
  });
  expect(fetch.mock.calls[1]![0]).toBe(`https://api.trello.com/1/cards/${card}`);
  expect(fetch.mock.calls[1]![1]?.method).toBe('PUT');
  expect(body(fetch.mock.calls[1]![1])).toEqual({
    name: 'ชื่อใหม่',
    desc: 'รายละเอียด',
    idList: list,
    due: '2026-02-03T17:00:00+07:00',
  });
  prepare({ ...receipt, closed: false });
  await run({ op: 'trelloEdit', card, due: null });
  expect(body(fetch.mock.calls[3]![1])).toEqual({ due: null });
  prepare({ ...receipt, closed: true });
  expect(await run({ op: 'trelloArchive', card })).toEqual({ url: 'https://trello.com/c/AbCd1234' });
  expect(body(fetch.mock.calls[5]![1])).toEqual({ closed: true });
  // an archive that Trello does not confirm is reported as uncertain
  prepare({ ...receipt, closed: false });
  expect(await run({ op: 'trelloArchive', card })).toContain('ตรวจปลายทาง');
  // another board's card, a list outside the board, and an empty edit never reach a write
  fetch.mockClear();
  fetch.mockImplementation(async () => Response.json(snapshot));
  expect(await run({ op: 'trelloArchive', card: other })).toContain('ไม่พบการ์ด');
  expect(await run({ op: 'trelloEdit', card, list: other })).toContain('ไม่พบรายการ');
  expect(await run({ op: 'trelloEdit', card })).toContain('ไม่มีอะไรให้แก้');
  expect(fetch.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
  // read-only routes and missing publish rights are refused before any request
  fetch.mockClear();
  const readOnly = JSON.stringify([{ house, zone, trello: { ...trello, write: undefined } }]);
  expect(await run({ op: 'trelloArchive', card }, readOnly)).toContain('อ่านเท่านั้น');
  expect(await runProvider(secret, house, zone, { op: 'trelloArchive', card }, () => false)).toContain('ไม่มีสิทธิ์');
  expect(fetch).not.toHaveBeenCalled();
});

it('hands the room feed a small card from a verified GitHub delivery, and never from an unverified one', async () => {
  const url = hook('github');
  const text = JSON.stringify({
    repository: { full_name: repo, default_branch: 'main' },
    installation: { id: 123 },
    action: 'opened',
    pull_request: { number: 9, title: 'งานใหม่', user: { login: 'demo' }, base: { ref: 'main' }, body: 'omitted' },
  });
  const value = await verifyTeamHook(secret, url, await hookHeaders('github', text), text);
  expect(value?.feed).toMatchObject({
    branch: 'main',
    pr: 9,
    card: { kind: 'pr', ref: 'pr:9', links: [{ url: `https://github.com/${repo}/pull/9` }] },
  });
  expect(JSON.stringify(value)).not.toContain('omitted');
  const forged = new Headers(await hookHeaders('github', text));
  forged.set('x-hub-signature-256', `sha256=${'0'.repeat(64)}`);
  expect(await verifyTeamHook(secret, url, forged, text)).toBeNull();
});
