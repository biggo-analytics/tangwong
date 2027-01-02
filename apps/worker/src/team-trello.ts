import type { ProviderAction, ProviderData } from '@tangwong/protocol/team';
import * as v from 'valibot';
import type { TeamRoute } from './team-integrations';
import { providerJson } from './upstream';

type Config = NonNullable<TeamRoute['trello']> & Pick<TeamRoute, 'send'>;
type Board = NonNullable<ProviderData['trello']>;
type Action = Extract<ProviderAction, { op: `trello${string}` }>;
const id = v.pipe(v.string(), v.regex(/^[a-f0-9]{24}$/));
const shortLink = v.pipe(v.string(), v.regex(/^[a-zA-Z0-9]{8}$/));
const label = v.pipe(
  v.string(),
  v.transform((s) =>
    s
      .replace(/\s+/gu, ' ')
      .trim()
      .slice(0, 140)
      .replace(/[\uD800-\uDBFF]$/u, ''),
  ),
);
const check = v.object({ id, state: v.picklist(['complete', 'incomplete']) });
const card = v.object({ id, shortLink, idList: id, idBoard: id });
const edited = v.object({ ...card.entries, closed: v.boolean() });
const snapshot = v.object({
  id,
  shortLink,
  name: label,
  closed: v.literal(false),
  lists: v.array(v.object({ id, name: label, idBoard: id })),
  cards: v.array(
    v.object({
      ...card.entries,
      name: label,
      due: v.nullable(v.pipe(v.string(), v.isoTimestamp())),
      dueComplete: v.optional(v.boolean()),
      idMembers: v.array(id),
    }),
  ),
  members: v.array(v.object({ id, username: v.nullish(v.string()) })),
  checklists: v.array(
    v.object({ idBoard: id, idCard: id, checkItems: v.array(v.object({ ...check.entries, name: label })) }),
  ),
});

/** A board comes in one piece with its lists, cards and checklists. This is a big one. */
const BOARD_BYTES = 1024 * 1024;
async function request(
  { key, token, send = providerJson }: Config,
  path: string,
  method: 'GET' | 'PUT' | 'POST' = 'GET',
  body?: object,
) {
  const init = {
    method,
    headers: {
      Authorization: `OAuth oauth_consumer_key="${key}", oauth_token="${token}"`,
      'Content-Type': 'application/json',
    },
    body: body && JSON.stringify(body),
  };
  const res = await send(`https://api.trello.com/1/${path}`, init, BOARD_BYTES);
  return res.data;
}
const fields =
  'fields=name,shortLink,closed&lists=open&list_fields=name,idBoard&cards=visible&card_fields=name,shortLink,idBoard,idList,due,dueComplete,idMembers&members=all&member_fields=username&checklists=all&checklist_fields=idBoard,idCard,checkItems';
const cardUrl = (key: string) => `https://trello.com/c/${key}`;
const utf8 = new TextEncoder();
type BoardCard = v.InferOutput<typeof snapshot>['cards'][number];
/** Of a board that is too big to show whole, what is still due comes first: the calendar of the house needs it. */
const rank = (c: BoardCard) => (c.due ? Number(!!c.dueComplete) : 2);
function project(board: v.InferOutput<typeof snapshot>): Board {
  const members = new Map(board.members.map((m) => [m.id, m.username]));
  const checks = new Map<string, Board['cards'][number]['checks']>();
  for (const list of board.checklists) {
    const rows = checks.get(list.idCard) ?? [];
    for (const c of list.checkItems) rows.push({ id: c.id, title: c.name, done: c.state === 'complete' });
    checks.set(list.idCard, rows);
  }
  const lists = board.lists.slice(0, 50).map(({ id, name }) => ({ id, name }));
  const visible = new Set(lists.map((l) => l.id));
  const data: Board = {
    name: board.name,
    url: `https://trello.com/b/${board.shortLink}`,
    lists,
    cards: [],
    cardsLimited: false,
    limited: lists.length < board.lists.length,
  };
  let bytes = utf8.encode(JSON.stringify(data)).length;
  const chosen: { at: number; row: Board['cards'][number] }[] = [];
  const cards = board.cards.map((c, at) => ({ c, at })).filter(({ c }) => visible.has(c.idList));
  for (const { c, at } of cards.sort((a, b) => rank(a.c) - rank(b.c))) {
    const items = checks.get(c.id) ?? [];
    const usernames = c.idMembers.flatMap((id) => members.get(id) || []);
    if (items.length > 20 || c.idMembers.length > 10 || usernames.length < c.idMembers.length) data.limited = true;
    const row = {
      id: c.id,
      list: c.idList,
      title: c.name,
      url: cardUrl(c.shortLink),
      ...(c.due ? { due: c.due, ...(c.dueComplete && { done: true }) } : {}),
      members: usernames.slice(0, 10),
      checks: items.slice(0, 20),
    };
    bytes += 1 + utf8.encode(JSON.stringify(row)).length;
    if (bytes > 98 * 1024 || chosen.length >= 100) break;
    chosen.push({ at, row });
  }
  // in the order of the board again
  data.cards = chosen.sort((a, b) => a.at - b.at).map(({ row }) => row);
  data.cardsLimited = data.cards.length < board.cards.length;
  if (data.cardsLimited) data.limited = true;
  return data;
}

/** Always check the latest board membership of the requested resources before changing anything. */
export async function runTrello(config: Config, action: Action, canPublish: () => boolean) {
  const board = v.parse(snapshot, await request(config, `boards/${config.board}?${fields}`));
  if (
    board.id !== config.board ||
    [...board.lists, ...board.cards, ...board.checklists].some((x) => x.idBoard !== config.board)
  )
    return 'ข้อมูลบอร์ดไม่ตรงกับการตั้งค่า';
  if (action.op === 'trelloSync') return { data: { trello: project(board) } };
  if (canPublish() !== true) return 'ไม่มีสิทธิ์ส่งข้อมูลจากห้องนี้';
  if ('list' in action && !board.lists.some((l) => l.id === action.list)) return 'ไม่พบรายการปลายทางในบอร์ดนี้';
  if ('card' in action && !board.cards.some((c) => c.id === action.card)) return 'ไม่พบการ์ดในบอร์ดนี้';
  if (action.op === 'trelloCheck') {
    if (
      !board.checklists.some((list) => list.idCard === action.card && list.checkItems.some((c) => c.id === action.item))
    )
      return 'ไม่พบข้อที่เลือกบนการ์ดนี้';
    const state = action.done ? 'complete' : 'incomplete';
    const updated = v.parse(
      check,
      await request(config, `cards/${action.card}/checkItem/${action.item}`, 'PUT', { state }),
    );
    if (updated.id !== action.item || updated.state !== state) throw new Error('unexpected checklist receipt');
    return {};
  }
  if (action.op === 'trelloEdit' || action.op === 'trelloArchive') {
    const body =
      action.op === 'trelloArchive'
        ? { closed: true }
        : {
            ...(action.title !== undefined ? { name: action.title } : {}),
            ...(action.desc !== undefined ? { desc: action.desc } : {}),
            ...(action.list ? { idList: action.list } : {}),
            ...(action.due === null ? { due: null } : action.due ? { due: `${action.due}T17:00:00+07:00` } : {}),
          };
    if (!Object.keys(body).length) return 'ไม่มีอะไรให้แก้';
    const receipt = v.parse(edited, await request(config, `cards/${action.card}`, 'PUT', body));
    if (
      receipt.id !== action.card ||
      receipt.idBoard !== config.board ||
      (action.op === 'trelloArchive' && receipt.closed !== true) ||
      (action.op === 'trelloEdit' && receipt.closed) ||
      (action.op === 'trelloEdit' && action.list && receipt.idList !== action.list)
    )
      throw new Error('unexpected card receipt');
    return { url: cardUrl(receipt.shortLink) };
  }
  const data =
    action.op === 'trelloCreate'
      ? await request(config, 'cards', 'POST', {
          idList: action.list,
          name: action.title,
          ...(action.due ? { due: `${action.due}T17:00:00+07:00` } : {}),
        })
      : await request(config, `cards/${action.card}`, 'PUT', { idList: action.list });
  const receipt = v.parse(card, data);
  if (
    receipt.idBoard !== config.board ||
    receipt.idList !== action.list ||
    (action.op === 'trelloMove' && receipt.id !== action.card)
  )
    throw new Error('unexpected card receipt');
  return { url: cardUrl(receipt.shortLink) };
}
