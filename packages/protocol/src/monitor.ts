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
