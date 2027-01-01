/** Only the e2e server uses this (E2E_FAKE_TEAM): fixed provider answers, no network. */
const repo = 'sample-org/sample-repo';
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
                ? [{ id: 'a'.repeat(24), name: 'บอร์ดตัวอย่าง' }]
                : null;
  return data ? { status: 200, ok: true as const, data } : { status: 404, ok: false, data: null };
}
