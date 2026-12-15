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
      | 'readyMs',
      number
    >
  >;
}

export interface MonitorDetail {
  meetingSizes: number[];
  zones: Record<'yard' | 'meeting' | 'private' | 'common', number>;
  cohorts: { age: number; members: number; returned: number }[];
  files: { used: number; quota: number; fileCount: number; storageBytes: number };
}

export interface MonitorAnalytics {
  from: number;
  until: number;
  step: number;
  counts: MonitorLive['counts'];
  bins: { at: number; counts: MonitorLive['counts'] }[];
  versions: { version: string; latest: number; requests: number; ms: number; errors: number }[];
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
