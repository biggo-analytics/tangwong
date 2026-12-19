import type { TeamView } from '@tangwong/protocol/team';
import { houseLimits } from './subscriptions';
import type { Project } from './team-project';
import { activeProjectZones } from './team-store';

/** Legacy houses have no plan. On expiry, pause excess rooms in a stable order without rewriting projects. */
export function projectAllowance(sql: SqlStorage, now: number) {
  const limits = houseLimits(sql, now);
  if (!limits) return;
  const zones = activeProjectZones(sql);
  return { features: limits.features, rooms: limits.rooms, active: zones.length, zones: zones.slice(0, limits.rooms) };
}

export function roomTools(sql: SqlStorage, zone: string, project: Project, now = Date.now()) {
  const allowance = projectAllowance(sql, now);
  const configured = project.enabled;
  if (!allowance) return { enabled: configured };
  const { features, rooms, active, zones } = allowance;
  const full = active >= rooms && !zones.includes(zone);
  const plan: TeamView['plan'] = { features, rooms, active, full, configured };
  return { enabled: full ? [] : configured.filter((f) => features.includes(f)), plan };
}
