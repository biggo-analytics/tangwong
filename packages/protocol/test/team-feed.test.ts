import { expect, it } from 'vitest';
import {
  branchWanted,
  DEFAULT_FEED,
  type FeedCard,
  feedFailure,
  feedForLevel,
  feedWanted,
  mergeCard,
  parseGithubEvent,
} from '../src/team-feed';

const repository = { full_name: 'org/repo', default_branch: 'main' };
const sha = 'a'.repeat(40);
const pull = { number: 7, title: 'Add the tab', user: { login: 'demo' }, base: { ref: 'main' } };

it('turns pull requests, reviews, runs, checks, deploys and pushes into one card each, with only github.com links', () => {
  const opened = parseGithubEvent('pull_request', {
    repository,
    action: 'opened',
    pull_request: { ...pull, changed_files: 3, additions: 10, deletions: 2 },
  })!;
  expect(opened.card).toMatchObject({
    kind: 'pr',
    ref: 'pr:7',
    title: 'PR #7 เปิดใหม่',
    links: [{ url: 'https://github.com/org/repo/pull/7' }],
  });
  expect(opened.card.detail).toContain('3 ไฟล์ +10 −2');
  const merged = parseGithubEvent('pull_request', {
    repository,
    action: 'closed',
    pull_request: { ...pull, merged: true },
  })!;
  expect(merged.card).toMatchObject({ ref: 'pr:7', state: 'ok', title: 'PR #7 merge แล้ว' });
  expect(parseGithubEvent('pull_request', { repository, action: 'labeled', pull_request: pull })).toBeNull();
  expect(
    parseGithubEvent('pull_request_review', {
      repository,
      action: 'submitted',
      review: { state: 'CHANGES_REQUESTED', user: { login: 'rv' } },
      pull_request: pull,
    })!.card,
  ).toMatchObject({ kind: 'review', state: 'bad', ref: 'review:7' });
  expect(
    parseGithubEvent('pull_request_review', {
      repository,
      action: 'submitted',
      review: { state: 'COMMENTED' },
      pull_request: pull,
    }),
  ).toBeNull();

  const run = (status: string, conclusion: string | null) =>
    parseGithubEvent('workflow_run', {
      repository,
      workflow_run: {
        name: 'CI',
        status,
        conclusion,
        head_sha: sha,
        head_branch: 'feat/x',
        html_url: 'https://github.com/org/repo/actions/runs/1',
        actor: { login: 'demo' },
        pull_requests: [{ number: 7 }],
      },
    })!;
  expect(run('in_progress', null).card).toMatchObject({ state: 'run', ref: `ci:${sha}` });
  expect(run('completed', 'success').card).toMatchObject({ state: 'ok', title: 'CI ผ่าน · PR #7' });
  const bad = run('completed', 'failure');
  expect(bad).toMatchObject({ pr: 7, actor: 'demo', branch: 'feat/x' });
  expect(bad.card.links.map((l) => l.label)).toEqual(['ดู log', 'เปิด PR']);
  expect(run('completed', 'cancelled')).toBeNull();
  // a link that is not on github.com is never kept
  const off = parseGithubEvent('workflow_run', {
    repository,
    workflow_run: { status: 'completed', conclusion: 'failure', head_sha: sha, html_url: 'https://evil.invalid/x' },
  })!;
  expect(off.card.links).toEqual([]);

  const check = parseGithubEvent('check_run', {
    repository,
    action: 'completed',
    check_run: {
      name: 'chat-activity.spec.ts',
      conclusion: 'failure',
      head_sha: sha,
      check_suite: { head_branch: 'feat/x' },
      html_url: 'https://github.com/org/repo/runs/9',
    },
  })!;
  expect(check.card).toMatchObject({ ref: `ci:${sha}`, lines: ['chat-activity.spec.ts'] });
  expect(
    parseGithubEvent('check_run', {
      repository,
      action: 'completed',
      check_run: { name: 'x', conclusion: 'success', head_sha: sha },
    }),
  ).toBeNull();

  const deploy = (state: string) =>
    parseGithubEvent('deployment_status', {
      repository,
      deployment_status: { state, target_url: 'https://github.com/org/repo/deployments/1' },
      deployment: { id: 5, sha, ref: 'main', environment: 'production', creator: { login: 'demo' } },
    });
  expect(deploy('success')!.card).toMatchObject({ kind: 'deploy', state: 'ok', ref: 'deploy:5' });
  expect(deploy('failure')).toMatchObject({ actor: 'demo', card: { state: 'bad' } });
  expect(deploy('pending')).toBeNull();

  const push = parseGithubEvent('push', {
    repository,
    ref: 'refs/heads/main',
    after: sha,
    head_commit: { message: 'Fix it\n\nbody' },
    sender: { login: 'demo' },
  })!;
  expect(push.card).toMatchObject({ kind: 'push', ref: `push:${sha}`, title: 'push เข้า main' });
  expect(push.card.detail).toContain('Fix it');
  expect(parseGithubEvent('push', { repository, ref: 'refs/heads/main', after: sha, deleted: true })).toBeNull();
  expect(parseGithubEvent('push', { repository })).toBeNull();
  expect(parseGithubEvent('ping', {})).toBeNull();
});

it('filters by switch and by the three branch modes, and defaults to PR open/merge, CI fail and deploy', () => {
  const hit = (kind: FeedCard['kind'], state: FeedCard['state'], branch: string, pr?: number, title = 'x') => ({
    card: { kind, state, ref: 'r', title, links: [] } as FeedCard,
    branch,
    defaultBranch: 'main',
    ...(pr ? { pr } : {}),
  });
  expect(feedWanted(DEFAULT_FEED, hit('pr', 'info', 'main', 7, 'PR #7 เปิดใหม่'))).toBe(true);
  expect(feedWanted(DEFAULT_FEED, hit('pr', 'info', 'main', 7, 'PR #7 ปิดแล้ว'))).toBe(false);
  expect(feedWanted(DEFAULT_FEED, hit('pr', 'ok', 'main', 7))).toBe(true);
  expect(feedWanted(DEFAULT_FEED, hit('ci', 'bad', 'main'))).toBe(true);
  expect(feedWanted(DEFAULT_FEED, hit('ci', 'ok', 'main'))).toBe(false);
  expect(feedWanted(DEFAULT_FEED, hit('ci', 'run', 'main'))).toBe(false);
  expect(feedWanted(DEFAULT_FEED, hit('deploy', 'bad', 'main'))).toBe(true);
  expect(feedWanted(DEFAULT_FEED, hit('review', 'ok', 'main', 7))).toBe(false);
  expect(feedWanted(DEFAULT_FEED, hit('push', 'info', 'main'))).toBe(false);
  expect(feedWanted({ ...DEFAULT_FEED, push: true, review: true, ciPass: true }, hit('push', 'info', 'main'))).toBe(
    true,
  );
  // branch modes
  expect(branchWanted({ ...DEFAULT_FEED, branches: 'main' }, { branch: 'feat/x', defaultBranch: 'main', pr: 7 })).toBe(
    false,
  );
  expect(
    branchWanted({ ...DEFAULT_FEED, branches: 'main-prs' }, { branch: 'feat/x', defaultBranch: 'main', pr: 7 }),
  ).toBe(true);
  expect(branchWanted({ ...DEFAULT_FEED, branches: 'main-prs' }, { branch: 'feat/x', defaultBranch: 'main' })).toBe(
    false,
  );
  const custom = { ...DEFAULT_FEED, branches: 'custom' as const, pattern: 'release/*, hotfix' };
  expect(branchWanted(custom, { branch: 'release/1.2', defaultBranch: 'main' })).toBe(true);
  expect(branchWanted(custom, { branch: 'release/1/2', defaultBranch: 'main' })).toBe(false);
  expect(branchWanted(custom, { branch: 'hotfix', defaultBranch: 'main' })).toBe(true);
  expect(branchWanted(custom, { branch: 'main', defaultBranch: 'main' })).toBe(false);
  // many wildcards are matched in linear time, not by backtracking
  const greedy = { ...DEFAULT_FEED, branches: 'custom' as const, pattern: '*a*a*a*a*a*a*a*a*b' };
  expect(branchWanted(greedy, { branch: 'a'.repeat(200), defaultBranch: 'main' })).toBe(false);
  expect(branchWanted(greedy, { branch: `${'a'.repeat(20)}b`, defaultBranch: 'main' })).toBe(true);
});

it('merges later events of one ref in place, keeps failing check names together, and gates people by level', () => {
  const run: FeedCard = {
    kind: 'ci',
    state: 'run',
    ref: 'ci:1',
    title: 'CI กำลังรัน',
    detail: 'CI · feat',
    links: [{ label: 'เปิด PR', url: 'https://github.com/a/b/pull/1' }],
  };
  const named: FeedCard = {
    kind: 'ci',
    state: 'bad',
    ref: 'ci:1',
    title: 'CI ล้ม',
    lines: ['a.spec'],
    links: [{ label: 'ดู log ที่ล้ม', url: 'https://github.com/a/b/runs/1' }],
  };
  const second: FeedCard = { ...named, lines: ['b.spec', 'a.spec'] };
  const merged = mergeCard(mergeCard(run, named), second);
  expect(merged).toMatchObject({ state: 'bad', title: 'CI ล้ม', detail: 'CI · feat', lines: ['a.spec', 'b.spec'] });
  expect(merged.links.map((l) => l.label)).toEqual(['ดู log ที่ล้ม', 'เปิด PR']);
  expect(mergeCard({ ...run, ref: 'other' }, named)).toBe(named);
  expect(feedFailure(merged)).toBe(true);
  expect(feedFailure(run)).toBe(false);
  expect(feedForLevel('off', merged)).toBe(false);
  expect(feedForLevel('fail', merged)).toBe(true);
  expect(feedForLevel('fail', { ...run, state: 'ok' })).toBe(false);
  expect(feedForLevel('all', run)).toBe(true);
});

it('gives every card the whole name, the status word and the rest of the line, beside the old title and detail', () => {
  const long = 'Add the tab '.repeat(12).trim();
  const merged = parseGithubEvent('pull_request', {
    repository,
    action: 'closed',
    pull_request: { ...pull, title: long, merged: true, changed_files: 2, additions: 5, deletions: 1 },
  })!.card;
  // the title is not cut to a line: the screen does that, and a tap shows it all
  expect(merged).toMatchObject({ name: long, word: 'merge แล้ว', meta: 'PR #7 · demo', title: 'PR #7 merge แล้ว' });
  expect(merged.detail).toContain('2 ไฟล์');
  // what a tap adds is only the size: the name and the person are already on the two lines
  expect(merged.more).toBe('2 ไฟล์ +5 −1');
  const review = parseGithubEvent('pull_request_review', {
    repository,
    action: 'submitted',
    review: { state: 'changes_requested', user: { login: 'mina-k' } },
    pull_request: pull,
  })!.card;
  expect(review).toMatchObject({ name: 'Add the tab', word: 'ขอให้แก้', meta: 'PR #7 · รีวิวโดย mina-k' });
  const run = parseGithubEvent('workflow_run', {
    repository,
    action: 'completed',
    workflow_run: {
      name: 'e2e',
      status: 'completed',
      conclusion: 'failure',
      head_sha: sha,
      head_branch: 'feat/x',
      pull_requests: [{ number: 7 }],
    },
  })!.card;
  expect(run).toMatchObject({ name: 'e2e', word: 'CI ล้ม', meta: 'PR #7 · feat/x' });
  const deploy = parseGithubEvent('deployment_status', {
    repository,
    deployment_status: { state: 'success' },
    deployment: { id: 3, sha, ref: 'main', environment: 'production' },
  })!.card;
  expect(deploy).toMatchObject({ name: 'deploy production', word: 'สำเร็จ', meta: 'main aaaaaaa' });
  const push = parseGithubEvent('push', {
    repository,
    ref: 'refs/heads/main',
    after: sha,
    head_commit: { message: 'Fix it\n\nmore' },
    sender: { login: 'demo' },
  })!.card;
  expect(push).toMatchObject({ name: 'Fix it', word: 'push', meta: 'main · aaaaaaa · demo' });
  // a failing check that names itself does not take the run's name away
  const check = parseGithubEvent('check_run', {
    repository,
    action: 'completed',
    check_run: { name: 'e2e (webkit)', conclusion: 'failure', head_sha: sha, check_suite: { head_branch: 'feat/x' } },
  })!.card;
  const both = mergeCard(run, check);
  expect(both).toMatchObject({ name: 'e2e', lines: ['e2e (webkit)'], meta: expect.stringContaining('feat/x') });
  expect(mergeCard(check, run)).toMatchObject({ name: 'e2e', lines: ['e2e (webkit)'] });
});
