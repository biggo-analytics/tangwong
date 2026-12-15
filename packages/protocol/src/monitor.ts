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
