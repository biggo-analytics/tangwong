/** One opted-in project. No individual identities, task text or external references. */
export type ExecutiveRow = {
  zone: string;
  name: string;
  today: string;
  open: number;
  late: number;
  review: number;
  blocked: number;
  /** Active blockers with a known start. Longest measures only their current episode. */
  timedBlocked: number;
  longestMs: number;
  /** All recorded blocked intervals across retained tasks, including active intervals. */
  blockedMs: number;
  /** Deliveries by consecutive seven-day Bangkok periods, oldest first, through today. */
  delivered: [number, number, number, number];
  /** Of those deliveries, how many had a due date and how many met that date. */
  due: number;
  onTime: number;
  /** Sum and sample size allow weighted cycle time across projects. */
  cycleMs: number;
  timedDeliveries: number;
};
