import { signal } from '@preact/signals';

/** The table whose "ชวนเพื่อน" picker is open (null: closed). The header opens it, the house screen shows it. */
export const invitePicker = signal<string | null>(null);
