import { signal } from '@preact/signals';

/** A full-screen view (a game table, the house call, the online meeting) is over the map and the panels, so nothing behind it is seen. */
export const covered = signal(false);
