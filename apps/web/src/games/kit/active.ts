import { signal } from '@preact/signals';

/** The table this screen is connected to, so the shared header can send "reset" without every game passing it down. */
export const activeTable = signal<{ table: string; send(msg: { t: string; op?: string }): void } | null>(null);
