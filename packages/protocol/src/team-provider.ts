import * as v from 'valibot';

export type TeamProvider = 'trello' | 'github' | 'slack' | 'line';

const trelloId = v.pipe(v.string(), v.regex(/^[a-f0-9]{24}$/));
const title = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(140), v.regex(/^[^\p{Cc}]+$/u));
const date = v.pipe(
  v.string(),
  v.isoDate(),
  v.check((s) => {
    const d = new Date(s);
    return Number.isFinite(d.valueOf()) && d.toISOString().slice(0, 10) === s;
  }),
);
const message = v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(2500));

/** Only the operator chooses destinations. All titles and messages are submitted for explicit publication. */
export const ProviderActionSchema = v.variant('op', [
  v.strictObject({ op: v.literal('trelloSync') }),
  v.strictObject({ op: v.literal('trelloCreate'), list: trelloId, title, due: v.optional(date) }),
  v.strictObject({ op: v.literal('trelloMove'), card: trelloId, list: trelloId }),
  v.strictObject({ op: v.literal('trelloCheck'), card: trelloId, item: trelloId, done: v.boolean() }),
  v.strictObject({
    op: v.literal('trelloEdit'),
    card: trelloId,
    title: v.optional(title),
    /** Write-only: descriptions are never read back into the view. */
    desc: v.optional(v.pipe(v.string(), v.maxLength(2000))),
    list: v.optional(trelloId),
    /** null clears the due date */
    due: v.optional(v.nullable(date)),
  }),
  /** Archive only (closed=true). Never a hard delete; it can be restored in Trello. */
  v.strictObject({ op: v.literal('trelloArchive'), card: trelloId }),
  v.strictObject({ op: v.literal('githubSync') }),
  /** Read-only: the files changed by one commit of the default branch. */
  v.strictObject({
    op: v.literal('githubCommit'),
    sha: v.pipe(v.string(), v.regex(/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/)),
  }),
  v.strictObject({ op: v.literal('githubCreate'), title, body: v.pipe(v.string(), v.maxLength(2000)) }),
  v.strictObject({ op: v.literal('slackSend'), text: message }),
  v.strictObject({ op: v.literal('lineAlert'), text: message }),
]);
export type ProviderAction = v.InferOutput<typeof ProviderActionSchema>;

export function providerOf({ op }: ProviderAction): TeamProvider {
  if (op === 'lineAlert') return 'line';
  if (op === 'slackSend') return 'slack';
  if (op === 'githubSync' || op === 'githubCommit' || op === 'githubCreate') return 'github';
  return 'trello';
}

/** Display projections only. No credentials, full descriptions, comments or raw webhook payloads. */
export interface ProviderData {
  trello?: {
    name: string;
    url: string;
    lists: { id: string; name: string }[];
    cards: {
      id: string;
      title: string;
      url: string;
      list: string;
      due?: string;
      /** The due date was ticked off on Trello. */
      done?: boolean;
      members: string[];
      checks: { id: string; title: string; done: boolean }[];
    }[];
    limited: boolean;
    /** Older cached boards only carry the aggregate flag, which includes checklist and member truncation. */
    cardsLimited?: boolean;
  };
  github?: {
    repo: string;
    issues: { number: number; title: string; url: string; state: string; assignees: string[] }[];
    pulls: {
      number: number;
      title: string;
      url: string;
      state: string;
      author: string;
      requestedReviewers?: string[];
      createdAt?: string;
      mergedAt?: string;
      review: string;
      checks: string;
      sha: string;
    }[];
    deployments: { environment: string; sha: string; state: string }[];
    /** Default branch name and its latest commits (newest first). Older cached data has neither. */
    branch?: string;
    commits?: { sha: string; title: string; author: string; at: string; pr?: number }[];
    /** The files of the one commit the viewer opened last; it is replaced by every later sync. */
    commitFiles?: {
      sha: string;
      additions: number;
      deletions: number;
      total: number;
      files: { name: string; add: number; del: number }[];
    };
    limited: boolean;
    /** Issue pagination is independent of deployments, PRs, assignees and reviewers. */
    issuesLimited?: boolean;
  };
}
