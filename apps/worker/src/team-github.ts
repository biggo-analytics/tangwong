import type { ProviderAction, ProviderData } from '@tangwong/protocol/team';
import * as v from 'valibot';
import { b64url } from './auth';
import type { TeamRoute } from './team-integrations';
import { providerJson } from './upstream';

type Config = NonNullable<TeamRoute['github']>;
type Action = Extract<ProviderAction, { op: `github${string}` }>;
type Repo = NonNullable<ProviderData['github']>;
const utf8 = new TextEncoder();
const segment = (data: object) => b64url(utf8.encode(JSON.stringify(data)));
const api = (path: string, token: string, body: object, send = providerJson) =>
  send(`https://api.github.com/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TangWong',
      'X-GitHub-Api-Version': '2026-03-10',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

const get = (path: string, token: string) =>
  providerJson(`https://api.github.com/${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'TangWong',
      'X-GitHub-Api-Version': '2026-03-10',
    },
  });

/** GitHub no longer grants this repository to this installation: not a passing outage. */
export class AccessLost extends Error {}

const grant = v.object({
  token: v.pipe(v.string(), v.minLength(1)),
  repositories: v.pipe(v.array(v.object({ full_name: v.string() })), v.length(1)),
});
/** Mint for one repository and operation only. Never cache a token or use sign-in credentials. */
export async function appJwt(issuer: string, privateKey: string) {
  const key = await crypto.subtle.importKey(
    'pkcs8',
    Uint8Array.from(atob(privateKey), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const now = Math.floor(Date.now() / 1000);
  const input = `${segment({ alg: 'RS256', typ: 'JWT' })}.${segment({ iat: now - 60, exp: now + 480, iss: issuer })}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, utf8.encode(input));
  return `${input}.${b64url(new Uint8Array(signature))}`;
}

/** Throws unless the installation grants exactly this repository. */
export async function installationToken(
  { clientId, privateKey, installation, repo }: Config,
  create: boolean,
  send = providerJson,
) {
  const jwt = await appJwt(clientId, privateKey);
  const token = await api(
    `app/installations/${installation}/access_tokens`,
    jwt,
    {
      repositories: [repo.split('/')[1]],
      permissions: create
        ? { issues: 'write' }
        : {
            contents: 'read',
            issues: 'read',
            pull_requests: 'read',
            checks: 'read',
            statuses: 'read',
            deployments: 'read',
          },
    },
    send,
  );
  if (token.status === 404 || token.status === 422) throw new AccessLost();
  const receipt = v.parse(grant, token.data);
  if (receipt.repositories[0]!.full_name.toLowerCase() !== repo.toLowerCase()) throw new Error('unexpected repository');
  return receipt.token;
}

// Request no file contents, bodies, e-mail addresses, comments, logs, webhook data or temporary URLs.
const query = `query TeamView($owner: String!, $name: String!) {
  repository(owner:$owner, name:$name) {
    nameWithOwner
    issues(first:25,states:[OPEN],orderBy:{field:UPDATED_AT,direction:DESC}) {
      pageInfo { hasNextPage }
      nodes { title number assignees(first:10) { pageInfo { hasNextPage } nodes { login } } }
    }
    pullRequests(first:25,orderBy:{field:UPDATED_AT,direction:DESC}) {
      pageInfo { hasNextPage }
      nodes {
        title number state isDraft createdAt mergedAt headRefOid reviewDecision
        author { login }
        reviewRequests(first:10) { pageInfo { hasNextPage } nodes { requestedReviewer { ... on User { login } } } }
        commits(last:1) { nodes { commit { statusCheckRollup { state } } } }
      }
    }
    defaultBranchRef {
      name
      target {
        ... on Commit {
          history(first:15) {
            nodes {
              oid messageHeadline committedDate
              author { name user { login } }
              associatedPullRequests(first:1) { nodes { number } }
            }
          }
        }
      }
    }
    deployments(first:10,orderBy:{field:CREATED_AT,direction:DESC}) {
      pageInfo { hasNextPage }
      nodes { environment commitOid latestStatus { state } }
    }
  }
}`;

const number = v.pipe(v.number(), v.safeInteger(), v.minValue(1));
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
const login = v.pipe(v.string(), v.maxLength(100));
const sha = v.pipe(v.string(), v.regex(/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/));
const timestamp = v.pipe(v.string(), v.isoTimestamp());
const status = v.nullable(v.object({ state: v.string() }));
const page = <T extends v.GenericSchema>(item: T, n: number) =>
  v.object({
    pageInfo: v.object({ hasNextPage: v.boolean() }),
    nodes: v.pipe(v.array(item), v.maxLength(n)),
  });
const issue = v.object({ title: label, number, assignees: page(v.object({ login }), 10) });
const pull = v.object({
  title: label,
  number,
  state: v.picklist(['OPEN', 'CLOSED', 'MERGED']),
  isDraft: v.boolean(),
  createdAt: timestamp,
  mergedAt: v.nullable(timestamp),
  headRefOid: sha,
  reviewDecision: v.nullable(v.string()),
  author: v.nullable(v.object({ login })),
  reviewRequests: v.nullable(
    page(v.object({ requestedReviewer: v.nullable(v.object({ login: v.optional(login) })) }), 10),
  ),
  commits: v.object({ nodes: v.array(v.object({ commit: v.object({ statusCheckRollup: status }) })) }),
});
const deployment = v.object({ environment: v.nullable(label), commitOid: sha, latestStatus: status });
const commitRow = v.object({
  oid: sha,
  messageHeadline: label,
  committedDate: timestamp,
  // The git author name is free text; only the GitHub login or a short name is kept, never an e-mail address.
  author: v.nullable(v.object({ name: v.nullish(v.string()), user: v.nullish(v.object({ login })) })),
  associatedPullRequests: v.nullish(v.object({ nodes: v.array(v.object({ number })) })),
});
const defaultBranch = v.nullish(
  v.object({
    name: v.pipe(v.string(), v.maxLength(255)),
    target: v.nullish(
      v.object({ history: v.optional(v.object({ nodes: v.pipe(v.array(commitRow), v.maxLength(15)) })) }),
    ),
  }),
);
const commitDetail = v.object({
  sha,
  stats: v.optional(v.object({ additions: v.number(), deletions: v.number() })),
  files: v.optional(
    v.pipe(v.array(v.object({ filename: v.string(), additions: v.number(), deletions: v.number() })), v.maxLength(300)),
  ),
});
const snapshot = v.object({
  errors: v.optional(v.pipe(v.array(v.unknown()), v.length(0))),
  data: v.object({
    repository: v.object({
      nameWithOwner: v.string(),
      issues: page(issue, 25),
      pullRequests: page(pull, 25),
      defaultBranchRef: defaultBranch,
      deployments: page(deployment, 10),
    }),
  }),
});
const created = v.object({ number, repository_url: v.string() });

function display(value?: string | null) {
  switch (value) {
    case 'APPROVED':
      return 'อนุมัติแล้ว';
    case 'CHANGES_REQUESTED':
      return 'ขอให้แก้ไข';
    case 'REVIEW_REQUIRED':
      return 'รอรีวิว';
    case 'ERROR':
      return 'เกิดข้อผิดพลาด';
    case 'FAILURE':
      return 'ไม่ผ่าน';
    case 'SUCCESS':
      return 'สำเร็จ';
    case 'INACTIVE':
      return 'ไม่ได้ใช้งาน';
    case 'IN_PROGRESS':
      return 'กำลังทำงาน';
    case 'QUEUED':
      return 'อยู่ในคิว';
    case 'EXPECTED':
    case 'PENDING':
      return 'รอผล';
    default:
      return 'ยังไม่มีข้อมูล';
  }
}

export async function runGithub(config: Config, action: Action, canPublish: () => boolean) {
  const { repo } = config;
  const token = await installationToken(config, action.op === 'githubCreate');
  const base = `https://github.com/${repo}`;
  if (action.op === 'githubCreate') {
    if (canPublish() !== true) return 'ไม่มีสิทธิ์ส่งข้อมูลจากห้องนี้';
    const res = await api(`repos/${repo}/issues`, token, { title: action.title, body: action.body });
    const receipt = v.parse(created, res.data);
    if (
      res.status !== 201 ||
      receipt.repository_url.toLowerCase() !== `https://api.github.com/repos/${repo.toLowerCase()}`
    )
      throw new Error('unexpected issue receipt');
    return { url: `${base}/issues/${receipt.number}` };
  }
  const [owner, name] = repo.split('/');
  const res = await api('graphql', token, { query, variables: { owner, name } });
  const { nameWithOwner, issues, pullRequests, deployments, defaultBranchRef } = v.parse(snapshot, res.data).data
    .repository;
  if (nameWithOwner.toLowerCase() !== repo.toLowerCase()) return 'ข้อมูลโครงการไม่ตรงกับการตั้งค่า';
  const github: Repo = {
    repo,
    issuesLimited: issues.pageInfo.hasNextPage,
    limited:
      issues.pageInfo.hasNextPage ||
      pullRequests.pageInfo.hasNextPage ||
      deployments.pageInfo.hasNextPage ||
      issues.nodes.some((i) => i.assignees.pageInfo.hasNextPage) ||
      pullRequests.nodes.some((p) => p.reviewRequests?.pageInfo.hasNextPage),
    issues: issues.nodes.map((i) => ({
      number: i.number,
      title: i.title,
      url: `${base}/issues/${i.number}`,
      state: 'เปิด',
      assignees: i.assignees.nodes.map((a) => a.login),
    })),
    pulls: pullRequests.nodes.map((p) => ({
      number: p.number,
      title: p.title,
      url: `${base}/pull/${p.number}`,
      author: p.author?.login ?? '',
      state: p.state === 'MERGED' ? 'รวมแล้ว' : p.state === 'CLOSED' ? 'ปิด' : p.isDraft ? 'ร่าง' : 'เปิด',
      review: display(p.reviewDecision),
      checks: display(p.commits.nodes[0]?.commit.statusCheckRollup?.state),
      sha: p.headRefOid,
      requestedReviewers: p.reviewRequests?.nodes.flatMap((x) => x.requestedReviewer?.login || []) ?? [],
      createdAt: p.createdAt,
      ...(p.mergedAt ? { mergedAt: p.mergedAt } : {}),
    })),
    deployments: deployments.nodes.map((d) => ({
      environment: d.environment ?? '',
      sha: d.commitOid,
      state: display(d.latestStatus?.state),
    })),
  };
  const history = defaultBranchRef?.target?.history?.nodes;
  if (defaultBranchRef && history) {
    github.branch = defaultBranchRef.name;
    github.commits = history.map((c) => ({
      sha: c.oid,
      title: c.messageHeadline,
      author:
        c.author?.user?.login ?? ((c.author?.name ?? '').includes('@') ? '' : (c.author?.name ?? '').slice(0, 40)),
      at: c.committedDate,
      ...(c.associatedPullRequests?.nodes[0] ? { pr: c.associatedPullRequests.nodes[0].number } : {}),
    }));
  }
  if (action.op === 'githubCommit') {
    // Only a commit that the list shows can be opened. A commit that cannot be opened never discards the snapshot:
    // the list is returned as it is, without commitFiles, so the shared cache stays fresh.
    if (github.commits?.some((c) => c.sha === action.sha)) {
      const detail = await get(`repos/${repo}/commits/${action.sha}`, token).catch(() => null);
      const parsed = detail?.ok ? v.safeParse(commitDetail, detail.data) : null;
      if (parsed?.success && parsed.output.sha === action.sha) {
        const files = parsed.output.files ?? [];
        github.commitFiles = {
          sha: action.sha,
          additions: parsed.output.stats?.additions ?? files.reduce((n, f) => n + f.additions, 0),
          deletions: parsed.output.stats?.deletions ?? files.reduce((n, f) => n + f.deletions, 0),
          total: files.length,
          files: files
            .slice(0, 30)
            .map((f) => ({ name: f.filename.slice(0, 200), add: f.additions, del: f.deletions })),
        };
      }
    }
  }
  if (utf8.encode(JSON.stringify(github)).length > 98 * 1024) return 'ข้อมูลโครงการมีขนาดเกินกำหนด';
  return { data: { github } };
}
