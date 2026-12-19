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
  v.strictObject({ op: v.literal('githubSync') }),
  v.strictObject({ op: v.literal('githubCreate'), title, body: v.pipe(v.string(), v.maxLength(2000)) }),
  v.strictObject({ op: v.literal('slackSend'), text: message }),
  v.strictObject({ op: v.literal('lineAlert'), text: message }),
]);
export type ProviderAction = v.InferOutput<typeof ProviderActionSchema>;

export function providerOf({ op }: ProviderAction): TeamProvider {
  if (op === 'lineAlert') return 'line';
  if (op === 'slackSend') return 'slack';
  if (op === 'githubSync' || op === 'githubCreate') return 'github';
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
    limited: boolean;
    /** Issue pagination is independent of deployments, PRs, assignees and reviewers. */
    issuesLimited?: boolean;
  };
}
