import { signal } from '@preact/signals';
import type { TaskServerMsg, TkBoardSummary, TkNotice, TkNoticeKind } from '@tangwong/protocol';
import type { TaskStore, TkSend } from './tasks';

/** A house receives the bell and board names even when nobody has opened its task screen yet. */
export class TaskInbox {
  /** The screen attaches its store once, on first open. Never share a store across sessions. */
  store?: TaskStore;
  readonly boards = signal<TkBoardSummary[] | null>(null);
  readonly notices = signal<{ items: TkNotice[]; unread: number; off: TkNoticeKind[] }>({
    items: [],
    unread: 0,
    off: [],
  });
  /** Where the screen should go next (a bell notice was clicked): the board and the card. */
  readonly goto = signal<{ board: number; card: number } | null>(null);
  /** The newest `tk_*` error code, for a toast. */
  readonly error = signal<string | null>(null);

  constructor(private readonly out: TkSend) {}

  /** Keep the bell, a pending deep link and the board screen on the same signals. */
  openStore(Store: typeof TaskStore): TaskStore {
    this.store ??= new Store(this.out, this);
    return this.store;
  }

  /** The house is connected, for the first time or again. The board screen may have opened before it. */
  reset() {
    if (this.store) this.store.reset();
    else if (this.boards.peek()) this.send({ t: 'tk.boards' });
  }

  handle(m: { t: string; code?: string }): boolean {
    if (this.store) return this.store.handle(m);
    if (m.t === 'error' && m.code?.startsWith('tk_')) {
      this.error.value = m.code;
      return true;
    }
    if (!m.t.startsWith('tk.')) return false;
    const msg = m as TaskServerMsg;
    if (msg.t === 'tk.notices') this.notices.value = { items: msg.items, unread: msg.unread, off: msg.off };
    if (msg.t === 'tk.boards') this.boards.value = msg.boards;
    if (msg.t === 'tk.gone' && msg.kind === 'board' && this.boards.value)
      this.boards.value = this.boards.value.filter((b) => b.id !== msg.id);
    return true;
  }

  /** Send any `tk.*` message (the UI builds the rest of them: labels, fields, checks, members, archive). */
  send(msg: { t: string; [k: string]: unknown }) {
    this.out(msg);
  }

  goTo(board: number, card: number) {
    this.goto.value = { board, card };
  }

  /** Ask for the boards I may see (the answer fills `boards`): the bell writes their names. */
  loadBoards() {
    this.send({ t: 'tk.boards' });
  }
  /** Ask for my notices (the answer fills `notices`). */
  loadNotices() {
    this.send({ t: 'tk.notices' });
  }
  /** Switch one kind of notice (and its push) on or off for me; the server answers with the new `off` list. */
  setNotify(kind: TkNoticeKind, on: boolean) {
    this.send({ t: 'tk.notify', kind, on });
  }
  markRead(ids?: number[]) {
    this.send({ t: 'tk.notice.read', ...(ids ? { ids } : {}) });
  }
}
