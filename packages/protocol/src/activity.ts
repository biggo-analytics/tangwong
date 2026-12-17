import type { Look, TableSummary } from './index';

/** Supplied only by the house, never read from a client's action. */
export interface ActivityContext {
  uid: string;
  name: string;
  now: number;
  members: string[];
  online: string[];
  inZone?: string[];
  staff: boolean;
  owner: boolean;
  zone: string;
  meetingZones: string[];
  tables: TableSummary[];
  looks: Record<string, Look>;
  schedule?(time: number, note: string): boolean;
}
