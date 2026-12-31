/** Operator-only HTTP views. Keep member identities, house invites and report text out of these responses. */
export interface MonitorHouse {
  id: string;
  name: string;
  created: number;
  active: number;
  members: number;
  banned: number;
  online: number;
  onlineUsers: number;
  daily: number;
  storageBytes: number;
}

export interface MonitorOverview {
  operator: boolean;
  linkedAccounts: number | null;
  operations: MonitorOperations;
  at: number;
  total: number;
  directoryBytes: number;
  musicUnits: number;
  musicLimit: number;
  flags: Record<'newHouses' | 'musicSearch' | 'reports', boolean>;
  queue: { category: string; count: number; oldest: number }[];
  capacity: number;
  houses: MonitorHouse[];
  unavailable: string[];
  next: string | null;
  /** Notices by e-mail. Null when it could not be read. Added after the first release. */
  mail?: MonitorMail | null;
}

/** What went out by e-mail today and what holds it up: numbers only, no address and no subject. */
export interface MonitorMail {
  /** Whether this site is set up to send mail. */
  on: boolean;
  /** Since midnight UTC, the day that the limit is counted by. */
  sent: number;
  failed: number;
  most: number;
  waiting: number;
  /** Accounts with a confirmed address. */
  people: number;
  /** Sending stops until then, because the service refused the site itself. */
  paused: number | null;
  /** The last failure and the service's own code for it. */
  trouble: { at: number; code: string } | null;
}

export interface MonitorLive {
  at: number;
  known: number;
  sampled: number;
  users: number;
  homes: number;
  connections: number;
  rooms: number;
  meeting: number;
  microphones: number;
  cameras: number;
  shares: number;
  games: number;
  until: number;
  counts: Partial<
    Record<
      | 'post'
      | 'notes'
      | 'music'
      | 'upload'
      | `game.${string}`
      | 'join'
      | 'full'
      | 'leave'
      | 'abnormal'
      | 'http'
      | 'http5xx'
      | 'httpSlow'
      | 'httpMs'
      | 'voice'
      /** One sample per expected incoming microphone per listener. Missing includes connections that never formed. */
      | 'voiceExpected'
      | 'voiceMissing'
      /** Elapsed time at sampling, and its own denominator to exclude older clients without timing data. */
      | 'voiceMissingMs'
      | 'voiceMissingTimed'
      | 'jitterMs'
      | 'jitterHigh'
      | 'rtt'
      | 'rttMs'
      | 'loss'
      | 'lossBps'
      | 'sfu'
      | 'mesh'
      | 'reconnect'
      | 'ready'
      | 'readyMs'
      /** Seconds with the microphone, camera or screen share on (added with the people view). */
      | 'micSec'
      | 'camSec'
      | 'shareSec'
      /** Media bytes up and down as the browsers report them, by path. */
      | 'netP2p'
      | 'netTurn'
      | 'netSfu',
      number
    >
  >;
}

export interface MonitorDetail {
  meetingSizes: number[];
  zones: Record<'yard' | 'meeting' | 'private' | 'common', number>;
  cohorts: { age: number; members: number; returned: number }[];
  files: { used: number; quota: number; fileCount: number; storageBytes: number };
  /** Current members who are not banned, by the Thai day they joined, newest first. Added after the first release. */
  joins?: MonitorDay[];
}

/** A count for one calendar day in Thailand. `day` is that day's midnight in Asia/Bangkok, in epoch milliseconds. */
export interface MonitorDay {
  day: number;
  count: number;
}

export interface MonitorAnalytics {
  from: number;
  until: number;
  step: number;
  counts: MonitorLive['counts'];
  bins: { at: number; counts: MonitorLive['counts'] }[];
  versions: { version: string; latest: number; requests: number; ms: number; errors: number }[];
  /** API samples of the listed versions per slot, so a rollout shows over time. Added after the first release. */
  releases?: { at: number; version: string; requests: number; ms: number; errors: number }[];
}

export type IncidentState = 'open' | 'acknowledged' | 'resolved';
export interface MonitorIncident {
  at: number;
  state: IncidentState;
  slow?: { ms: number; baseline: number };
  failures?: { n: number; total: number };
  jitter?: { n: number; total: number };
  disconnect?: { n: number; total: number };
  full?: number;
}

export type MonitorChange =
  | { kind: 'feature'; name: keyof MonitorOverview['flags']; expected: boolean; enabled: boolean }
  | { kind: 'incident'; at: number; expected: IncidentState; state: IncidentState };

export interface MonitorOperations {
  incidents: MonitorIncident[];
  changes: { at: number; change: MonitorChange }[];
}

/**
 * The history the Worker already keeps, as counts and times only. Incidents and operator actions cover the seven days
 * of five-minute counters, newest first; only incidents of the last 24 hours accept a change. Houses, accounts and
 * member joins count what still exists, so a deleted house, an unlinked sign-in or an erased account is gone from them.
 */
export interface MonitorHistory {
  at: number;
  incidents: MonitorIncident[];
  changes: MonitorOperations['changes'];
  /** Houses in the registry by the day they were created, newest first. */
  houses: MonitorDay[];
  /** Accounts by the day of their oldest kept sign-in link, and links by provider. Null when unreadable. */
  accounts: { days: MonitorDay[]; providers: (MonitorDay & { provider: string })[] } | null;
  /** Reports still waiting, by the day they came in. */
  reports: (MonitorDay & { category: string })[];
}

/**
 * What each person did, by name, in the houses used during the range (ADR 0028). `values` holds counts and seconds by key:
 * `online`, `away`, `visits`, `talk`, `mic`, `cam`, `share`, `z.<zone kind>` (seconds), `f.<feature>` (uses),
 * `g.<game>` (rounds), `gt.<game>` (seconds), `hr.<0-23>` and `dev.m`/`dev.d` (visits), and
 * `n.<path>.<kind>.<u|d>` (bytes). Unknown keys are for newer pages to show.
 */
export interface MonitorPerson {
  name: string;
  /** The houses this person used in the range, by name. */
  houses: string[];
  /** Thai days with any activity, oldest first. */
  days: number[];
  /** When this person first joined any of those houses (still a member). */
  joined?: number;
  values: Record<string, number>;
}

export interface MonitorPeople {
  at: number;
  from: number;
  days: number;
  /** Houses used in the range, how many were read and whether more were left out. */
  houses: { used: number; read: number; partial: boolean };
  people: MonitorPerson[];
  /** All people by Thai day: how many were active and the summed values. */
  daily: { day: number; people: number; values: Record<string, number> }[];
}

/**
 * Cloudflare's own account usage for Realtime relays, when the Worker has an analytics token. Bytes; `month` is the
 * calendar month to date (UTC), `days` the last 30 UTC days. Null parts could not be read.
 */
export interface MonitorCloud {
  at: number;
  configured: boolean;
  turn: { month: { egress: number; ingress: number }; days: { day: number; egress: number; ingress: number }[] } | null;
  sfu: { month: { egress: number; ingress: number }; days: { day: number; egress: number; ingress: number }[] } | null;
}

/** What an operator's one-off "replace the rooms with a plan" counts (a dry run changes nothing). */
export interface ReplanReport {
  rooms: number;
  walls: number;
  doors: number;
  /** Furniture soft-deleted with the rooms (the claimed desks' chairs, tables and on-desk items that move are not in it). */
  decor: number;
  /** Open board-game set tables in those rooms (a table with a game running blocks the apply). */
  tables: number;
  /** Rooms that are private or have an owner. */
  privateRooms: number;
  /** Claimed desks that move to a desk spot of the new plan, and the on-desk items that go with them. */
  desksMoved: number;
  itemsMoved: number;
  /** Claimed desks with no free spot: released, their items kept for recovery. */
  desksReleased: number;
  /** Free desk spots the new plan has. */
  spots: number;
}

export type ReplanResult = { ok: true; report: ReplanReport; applied: boolean } | { ok: false; reason: string };

export type ReplanRestoreResult = { ok: true } | { ok: false; reason: 'none' | 'expired' };

/** One waiting report as an operator reads it in /admin (the text and how many pictures it has). */
export interface MonitorReport {
  id: string;
  category: string;
  message: string;
  created: number;
  images: number;
}
/** A page of waiting reports, oldest first; `next` is the cursor of the following page. */
export interface MonitorReportPage {
  reports: MonitorReport[];
  next: string | null;
  pending: number;
}
/** What the reporter may read about their own report: no text, only the status and the operator's reply. */
export type ReportStatus = 'open' | 'fixed' | 'wontfix';
export interface MyReport {
  id: string;
  category: string;
  status: ReportStatus;
  reply: string;
  created: number;
  closed: number | null;
  /** How many pictures the team attached to the reply (read at `/api/reports/:id/reply-images/:n`). Absent on old servers. */
  replyImages?: number;
}
