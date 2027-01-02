import * as v from 'valibot';

/**
 * GitHub in the meeting-room chat. One pure place that turns a verified webhook body into a small card, decides whether
 * the room wants it, and merges updates into the card already shown. The worker and any other webhook path call it.
 */

export const FEED_BRANCH_MODES = ['main', 'main-prs', 'custom'] as const;
export const FeedConfigSchema = v.strictObject({
  /** PR opened / merged */
  pr: v.boolean(),
  /** review approved / changes requested */
  review: v.boolean(),
  ciFail: v.boolean(),
  ciPass: v.boolean(),
  /** deploy succeeded / failed */
  deploy: v.boolean(),
  /** a direct push to a branch */
  push: v.boolean(),
  branches: v.picklist(FEED_BRANCH_MODES),
  /** Used by the custom mode: comma separated names, `*` matches within one path part (release/*). */
  pattern: v.pipe(v.string(), v.maxLength(100), v.regex(/^[A-Za-z0-9._/*,-]*$/)),
});
export type FeedConfig = v.InferOutput<typeof FeedConfigSchema>;
export const DEFAULT_FEED: FeedConfig = {
  pr: true,
  review: false,
  ciFail: true,
  ciPass: false,
  deploy: true,
  push: false,
  branches: 'main-prs',
  pattern: '',
};

/** What a person wants to hear about as a notification, per room. */
export const FEED_LEVELS = ['off', 'fail', 'all'] as const;
export type FeedLevel = (typeof FEED_LEVELS)[number];

export type FeedKind = 'pr' | 'review' | 'ci' | 'deploy' | 'push';
export interface FeedCard {
  kind: FeedKind;
  /** run = still going, ok, bad = failed, info = neutral */
  state: 'run' | 'ok' | 'bad' | 'info';
  /** One card per PR or run: a later event with the same ref replaces it. */
  ref: string;
  title: string;
  detail?: string;
  /**
   * Added later, all optional: the chat draws a news row from them. Cards stored before have none of them and are drawn
   * from `title` and `detail`. `name` is the PR title or the name of the run, whole; `word` is the status in a word;
   * `meta` is the rest of the second line (PR number, person, branch).
   */
  name?: string;
  word?: string;
  meta?: string;
  /** What a tap adds that the two lines do not say (the size of a change). */
  more?: string;
  /** Names of the failing checks. */
  lines?: string[];
  /** When a later event last changed the card in a chat room. The message itself keeps the time it first came. */
  updated?: number;
  links: { label: string; url: string }[];
}
/** What the parser also learns, and the card never carries to clients. */
export interface FeedHit {
  card: FeedCard;
  branch: string;
  defaultBranch: string;
  /** The PR this event belongs to, when GitHub says so. */
  pr?: number;
  /** GitHub login of the person to tell on a failure. */
  actor?: string;
}

const MAX_LINES = 5;
const clip = (s: string, n: number) =>
  s
    .replace(/\s+/gu, ' ')
    .trim()
    .slice(0, n)
    .replace(/[\uD800-\uDBFF]$/u, '');
const login = (s?: string | null) => (s && /^[A-Za-z0-9-]{1,39}(\[bot\])?$/.test(s) ? s : undefined);
const githubUrl = (repo: string, ...path: string[]) => `https://github.com/${repo}/${path.join('/')}`;
/** Only a github.com address from the payload is ever linked. */
const safe = (s: unknown) => {
  try {
    const u = new URL(String(s));
    return u.protocol === 'https:' && u.hostname === 'github.com' && !u.username && !u.password ? u.href : undefined;
  } catch {
    return undefined;
  }
};

const num = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
const str = v.pipe(v.string(), v.maxLength(2000));
const user = v.nullish(v.object({ login: v.optional(str) }));
const repoOf = v.object({ full_name: str, default_branch: v.optional(str) });
const common = { repository: repoOf, action: v.optional(str) };
const sha = v.pipe(v.string(), v.regex(/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/));
const prBody = v.object({
  ...common,
  pull_request: v.object({
    number: num,
    title: str,
    merged: v.optional(v.boolean()),
    user,
    base: v.object({ ref: str }),
    additions: v.optional(v.number()),
    deletions: v.optional(v.number()),
    changed_files: v.optional(v.number()),
  }),
});
const reviewBody = v.object({
  ...common,
  review: v.object({ state: str, user }),
  pull_request: v.object({ number: num, title: str, user, base: v.object({ ref: str }) }),
});
const runBody = v.object({
  ...common,
  workflow_run: v.object({
    name: v.nullish(str),
    status: v.nullish(str),
    conclusion: v.nullish(str),
    head_sha: sha,
    head_branch: v.nullish(str),
    html_url: v.optional(str),
    actor: user,
    pull_requests: v.optional(v.array(v.object({ number: num }))),
  }),
});
const checkBody = v.object({
  ...common,
  check_run: v.object({
    name: str,
    status: v.nullish(str),
    conclusion: v.nullish(str),
    head_sha: sha,
    html_url: v.optional(str),
    check_suite: v.optional(v.object({ head_branch: v.nullish(str) })),
    pull_requests: v.optional(v.array(v.object({ number: num }))),
  }),
});
const deployBody = v.object({
  ...common,
  deployment_status: v.object({
    state: str,
    log_url: v.optional(v.nullable(str)),
    target_url: v.optional(v.nullable(str)),
  }),
  deployment: v.object({ id: num, sha, ref: str, environment: v.nullish(str), creator: user }),
});
const pushBody = v.object({
  ...common,
  ref: str,
  after: str,
  deleted: v.optional(v.boolean()),
  pusher: v.optional(v.object({ name: v.optional(str) })),
  sender: user,
  head_commit: v.nullish(v.object({ message: str })),
  compare: v.optional(str),
  commits: v.optional(v.array(v.unknown())),
});

const branchOf = (ref: string | null | undefined) => (ref ?? '').replace(/^refs\/heads\//, '');

/** The events a webhook may be asked for. `workflow_run` was added for CI and deploys that run on Actions. */
export const FEED_EVENTS = new Set([
  'pull_request',
  'pull_request_review',
  'workflow_run',
  'check_run',
  'deployment_status',
  'push',
]);

/** Turn one verified GitHub delivery into a hit, or null for anything the feed does not show. Never throws. */
export function parseGithubEvent(event: string, payload: unknown): FeedHit | null {
  try {
    return parse(event, payload);
  } catch {
    return null;
  }
}

function parse(event: string, payload: unknown): FeedHit | null {
  switch (event) {
    case 'pull_request': {
      const p = v.parse(prBody, payload);
      const { pull_request: pr, repository: r, action } = p;
      const merged = action === 'closed' && pr.merged === true;
      if (!(action === 'opened' || action === 'reopened' || action === 'ready_for_review' || action === 'closed'))
        return null;
      const n = pr.number;
      const size =
        pr.changed_files !== undefined ? ` · ${pr.changed_files} ไฟล์ +${pr.additions ?? 0} −${pr.deletions ?? 0}` : '';
      return {
        card: {
          kind: 'pr',
          state: merged ? 'ok' : 'info',
          ref: `pr:${n}`,
          title: `PR #${n} ${merged ? 'merge แล้ว' : action === 'closed' ? 'ปิดแล้ว' : 'เปิดใหม่'}`,
          detail: clip(`${pr.title} · ${login(pr.user?.login) ?? ''}${size}`, 200),
          name: clip(pr.title, 200),
          word: merged ? 'merge แล้ว' : action === 'closed' ? 'ปิดแล้ว' : 'เปิดใหม่',
          meta: [`PR #${n}`, login(pr.user?.login)].filter(Boolean).join(' · '),
          ...(size ? { more: size.replace(/^ · /, '') } : {}),
          links: [{ label: 'เปิด PR', url: githubUrl(r.full_name, 'pull', String(n)) }],
        },
        branch: pr.base.ref,
        defaultBranch: r.default_branch ?? 'main',
        pr: n,
      };
    }
    case 'pull_request_review': {
      const p = v.parse(reviewBody, payload);
      if (p.action !== 'submitted') return null;
      const state = p.review.state.toLowerCase();
      if (state !== 'approved' && state !== 'changes_requested') return null;
      const n = p.pull_request.number;
      return {
        card: {
          kind: 'review',
          state: state === 'approved' ? 'ok' : 'bad',
          ref: `review:${n}`,
          title: `${state === 'approved' ? 'อนุมัติ' : 'ขอให้แก้'} · PR #${n}`,
          detail: clip(`${p.pull_request.title} · รีวิวโดย ${login(p.review.user?.login) ?? ''}`, 200),
          name: clip(p.pull_request.title, 200),
          word: state === 'approved' ? 'อนุมัติ' : 'ขอให้แก้',
          meta: [`PR #${n}`, p.review.user?.login && `รีวิวโดย ${login(p.review.user.login) ?? ''}`]
            .filter(Boolean)
            .join(' · '),
          links: [{ label: 'เปิด PR', url: githubUrl(p.repository.full_name, 'pull', String(n)) }],
        },
        branch: p.pull_request.base.ref,
        defaultBranch: p.repository.default_branch ?? 'main',
        pr: n,
      };
    }
    case 'workflow_run': {
      const p = v.parse(runBody, payload);
      const w = p.workflow_run;
      const failed = ['failure', 'timed_out', 'startup_failure'].includes(w.conclusion ?? '');
      const done = w.status === 'completed';
      if (done && !failed && w.conclusion !== 'success') return null;
      const pr = w.pull_requests?.[0]?.number;
      return {
        card: {
          kind: 'ci',
          state: !done ? 'run' : failed ? 'bad' : 'ok',
          ref: `ci:${w.head_sha}`,
          title: `${failed ? 'CI ล้ม' : done ? 'CI ผ่าน' : 'CI กำลังรัน'}${pr ? ` · PR #${pr}` : ''}`,
          detail: clip(`${w.name ?? 'workflow'} · ${branchOf(w.head_branch)}`, 200),
          name: clip(w.name ?? 'workflow', 120),
          word: failed ? 'CI ล้ม' : done ? 'CI ผ่าน' : 'CI กำลังรัน',
          meta: [pr ? `PR #${pr}` : '', clip(branchOf(w.head_branch), 80)].filter(Boolean).join(' · '),
          links: [
            ...(safe(w.html_url) ? [{ label: 'ดู log', url: safe(w.html_url)! }] : []),
            ...(pr ? [{ label: 'เปิด PR', url: githubUrl(p.repository.full_name, 'pull', String(pr)) }] : []),
          ],
        },
        branch: branchOf(w.head_branch),
        defaultBranch: p.repository.default_branch ?? 'main',
        ...(pr ? { pr } : {}),
        ...(login(w.actor?.login) ? { actor: login(w.actor?.login)! } : {}),
      };
    }
    case 'check_run': {
      // Only a failing check matters: it names itself on the CI card of the same commit.
      const p = v.parse(checkBody, payload);
      const c = p.check_run;
      if (p.action !== 'completed' || !['failure', 'timed_out'].includes(c.conclusion ?? '')) return null;
      const pr = c.pull_requests?.[0]?.number;
      return {
        card: {
          kind: 'ci',
          state: 'bad',
          ref: `ci:${c.head_sha}`,
          title: `CI ล้ม${pr ? ` · PR #${pr}` : ''}`,
          lines: [clip(c.name, 120)],
          word: 'CI ล้ม',
          meta: [pr ? `PR #${pr}` : '', clip(branchOf(c.check_suite?.head_branch), 80)].filter(Boolean).join(' · '),
          links: [
            ...(safe(c.html_url) ? [{ label: 'ดู log ที่ล้ม', url: safe(c.html_url)! }] : []),
            ...(pr ? [{ label: 'เปิด PR', url: githubUrl(p.repository.full_name, 'pull', String(pr)) }] : []),
          ],
        },
        branch: branchOf(c.check_suite?.head_branch),
        defaultBranch: p.repository.default_branch ?? 'main',
        ...(pr ? { pr } : {}),
      };
    }
    case 'deployment_status': {
      const p = v.parse(deployBody, payload);
      const s = p.deployment_status.state;
      if (s !== 'success' && s !== 'failure' && s !== 'error') return null;
      const bad = s !== 'success';
      const url = safe(p.deployment_status.log_url) ?? safe(p.deployment_status.target_url);
      return {
        card: {
          kind: 'deploy',
          state: bad ? 'bad' : 'ok',
          ref: `deploy:${p.deployment.id}`,
          title: `deploy ${bad ? 'ล้ม' : 'สำเร็จ'}${p.deployment.environment ? ` · ${clip(p.deployment.environment, 40)}` : ''}`,
          detail: `${branchOf(p.deployment.ref)} ${p.deployment.sha.slice(0, 7)}`,
          name: `deploy${p.deployment.environment ? ` ${clip(p.deployment.environment, 40)}` : ''}`,
          word: bad ? 'ล้ม' : 'สำเร็จ',
          meta: `${clip(branchOf(p.deployment.ref), 80)} ${p.deployment.sha.slice(0, 7)}`,
          links: [
            ...(url ? [{ label: bad ? 'ดู log' : 'ดูรายละเอียด', url }] : []),
            { label: 'ดู commit', url: githubUrl(p.repository.full_name, 'commit', p.deployment.sha) },
          ],
        },
        branch: branchOf(p.deployment.ref),
        defaultBranch: p.repository.default_branch ?? 'main',
        ...(bad && login(p.deployment.creator?.login) ? { actor: login(p.deployment.creator?.login)! } : {}),
      };
    }
    case 'push': {
      const p = v.parse(pushBody, payload);
      if (p.deleted || !p.ref.startsWith('refs/heads/')) return null;
      const b = branchOf(p.ref);
      const sha7 = p.after.slice(0, 7);
      return {
        card: {
          kind: 'push',
          state: 'info',
          ref: `push:${p.after}`,
          title: `push เข้า ${clip(b, 60)}`,
          detail: clip(
            `${sha7} · ${p.head_commit?.message.split('\n')[0] ?? ''} · ${login(p.sender?.login) ?? ''}`,
            200,
          ),
          name: clip(p.head_commit?.message.split('\n')[0] || `push เข้า ${b}`, 200),
          word: 'push',
          meta: [clip(b, 60), sha7, login(p.sender?.login)].filter(Boolean).join(' · '),
          links: [{ label: 'ดู commit', url: githubUrl(p.repository.full_name, 'commit', p.after) }],
        },
        branch: b,
        defaultBranch: p.repository.default_branch ?? 'main',
      };
    }
    default:
      return null;
  }
}

/** One path part against a glob where `*` matches any run of characters: linear time, no regular expressions. */
function partMatches(glob: string, text: string): boolean {
  let g = 0;
  let t = 0;
  let star = -1;
  let mark = 0;
  while (t < text.length) {
    if (g < glob.length && glob[g] === '*') {
      star = g++;
      mark = t;
    } else if (g < glob.length && glob[g] === text[t]) {
      g++;
      t++;
    } else if (star >= 0) {
      g = star + 1;
      t = ++mark;
    } else return false;
  }
  while (glob[g] === '*') g++;
  return g === glob.length;
}
/** `*` stays within one path part (release/* matches release/1.2, not release/1/2). */
const globMatches = (glob: string, branch: string) => {
  const gp = glob.split('/');
  const bp = branch.split('/');
  return gp.length === bp.length && gp.every((part, i) => partMatches(part, bp[i]!));
};
/** Does the room want events of this branch? */
export function branchWanted(cfg: FeedConfig, hit: Pick<FeedHit, 'branch' | 'defaultBranch' | 'pr'>): boolean {
  if (cfg.branches === 'main') return hit.branch === hit.defaultBranch;
  if (cfg.branches === 'main-prs') return hit.branch === hit.defaultBranch || hit.pr !== undefined;
  return cfg.pattern
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 10)
    .some((g) => hit.branch.length <= 255 && globMatches(g, hit.branch));
}

/** Which switch a card belongs to, and so whether the room shows it as it stands. */
export function feedWanted(cfg: FeedConfig, hit: FeedHit): boolean {
  if (!branchWanted(cfg, hit)) return false;
  const { kind, state } = hit.card;
  switch (kind) {
    case 'pr':
      return cfg.pr && (state === 'ok' || hit.card.title.endsWith('เปิดใหม่'));
    case 'review':
      return cfg.review;
    case 'ci':
      return state === 'bad' ? cfg.ciFail : cfg.ciPass;
    case 'deploy':
      return cfg.deploy;
    case 'push':
      return cfg.push;
  }
}

/** Does this card reach a person who asked for this level? A failure is a CI or deploy that failed. */
export const feedFailure = (c: FeedCard) => (c.kind === 'ci' || c.kind === 'deploy') && c.state === 'bad';
export const feedForLevel = (level: FeedLevel, c: FeedCard) => level === 'all' || (level === 'fail' && feedFailure(c));

/** A newer event for the same ref replaces the card; names of failing checks are kept together. */
export function mergeCard(old: FeedCard | undefined, next: FeedCard): FeedCard {
  if (!old || old.ref !== next.ref) return next;
  const lines = [...new Set([...(old.lines ?? []), ...(next.lines ?? [])])].slice(0, MAX_LINES);
  // a check naming itself must not turn a card that already shows the whole run back into a bare one
  const keepDetail = !next.detail && old.detail ? { detail: old.detail } : {};
  const keepRow = {
    ...(!next.more && old.more ? { more: old.more } : {}),
    ...(!next.name && old.name ? { name: old.name } : {}),
    ...(!next.meta && old.meta ? { meta: old.meta } : {}),
  };
  const links = [...next.links, ...old.links.filter((l) => !next.links.some((n) => n.label === l.label))];
  return { ...next, ...keepDetail, ...keepRow, ...(lines.length ? { lines } : {}), links: links.slice(0, 4) };
}
