/** Only the e2e server uses this (E2E_FAKE_TEAM): fixed provider answers, no network. */
const repo = 'sample-org/sample-repo';
const DAY = 86_400_000;
const idOf = (letter: string) => letter.repeat(24);
/** A Trello board with one card that is due tomorrow at five in the afternoon, Thai time, and one without a day. */
function board() {
  const idBoard = idOf('a');
  const idList = idOf('b');
  const due = new Date((Math.floor((Date.now() + 7 * 3_600_000) / DAY) + 1) * DAY + 10 * 3_600_000).toISOString();
  const card = { idBoard, idList, dueComplete: false, idMembers: [] };
  return {
    id: idBoard,
    shortLink: 'bOaRd001',
    name: 'บอร์ดตัวอย่าง',
    closed: false,
    lists: [{ id: idList, name: 'กำลังทำ', idBoard }],
    cards: [
      { ...card, id: idOf('c'), shortLink: 'cArD0001', name: 'ส่งแบบร่างให้ลูกค้า', due },
      { ...card, id: idOf('d'), shortLink: 'cArD0002', name: 'คิดชื่อร้าน', due: null },
    ],
    members: [],
    checklists: [],
  };
}
/** The install page the e2e server names, as a real GitHub App's would be. */
export const FAKE_INSTALL = 'https://github.com/apps/tangwong-test/installations/new';

export async function fakeTeamProvider(url: string, _init: RequestInit = {}) {
  const { pathname } = new URL(url);
  const data: unknown =
    pathname === '/app'
      ? { client_id: 'fake-client', slug: 'tangwong-fake' }
      : pathname === '/login/oauth/access_token'
        ? { access_token: 'fake-user-token' }
        : pathname === '/user/installations'
          ? { installations: [{ id: 1, app_id: 1 }] }
          : pathname === '/user/installations/1/repositories'
            ? { total_count: 1, repositories: [{ full_name: repo, permissions: { push: true } }] }
            : pathname === '/app/installations/1/access_tokens'
              ? { token: 'fake-installation-token', repositories: [{ full_name: repo }] }
              : pathname === '/1/members/me/boards'
                ? [{ id: idOf('a'), name: 'บอร์ดตัวอย่าง' }]
                : pathname === `/1/boards/${idOf('a')}`
                  ? board()
                  : null;
  return data ? { status: 200, ok: true as const, data } : { status: 404, ok: false, data: null };
}
