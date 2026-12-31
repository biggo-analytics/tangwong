import { signal } from '@preact/signals';
import {
  CLOSE_SIGNED_OUT,
  encodeTable,
  type ResetEnd,
  type ResetRequest,
  type TableChat,
  type ThrowItem,
} from '@tangwong/protocol';
import { trackEvent } from './analytics';
import { LiveSocket, readMessage } from './live-socket';

type ServerMsg<V> =
  | { v: 1; t: 'welcome'; you: string; bin?: true }
  | { v: 1; t: 'closed' }
  | { v: 1; t: 'deleted' }
  | { v: 1; t: 'state'; view: V }
  | { v: 1; t: 'say'; seat: number; text: string }
  | { v: 1; t: 'chat'; msg: TableChat }
  | { v: 1; t: 'chats'; msgs: TableChat[] }
  | { v: 1; t: 'throw'; from: number; seat: number; item: ThrowItem }
  | { v: 1; t: 'restarted'; name: string }
  | { v: 1; t: 'resetreq'; req: ResetRequest | null; ended?: { reason: ResetEnd; name: string } }
  | { v: 1; t: 'error'; code: string; message: string };

const ERRORS: Record<string, string> = {
  not_your_turn: 'ยังไม่ถึงตาคุณ',
  seat_taken: 'มีคนนั่งที่นี่แล้ว',
  not_seated: 'ต้องนั่งที่โต๊ะก่อน',
  already_seated: 'คุณนั่งอยู่แล้ว',
  insufficient: 'ชิปไม่พอ ลองรับเงินเดือนรายวันก่อน',
  no_chips: 'ชิปไม่พอ ลองรับเงินเดือนรายวันก่อน',
  rate_limited: 'กดเร็วเกินไป',
  bots_off: 'วงนี้ให้คนเล่นเท่านั้น เพิ่มบอทไม่ได้',
};

/**
 * Live connection to one game table (any game: `V` is the game's view, `Out` its messages). The server is authoritative; this only mirrors the player view. */
export class GameConnection<V, Out extends { t: string }> {
  readonly view = signal<V | null>(null);
  readonly you = signal<string>('');
  readonly online = signal(false);
  /** The table-only chat so far (the table sends the history on connect, then each new line). */
  readonly chat = signal<TableChat[]>([]);
  onSay?: (seat: number, text: string) => void;
  onThrow?: (from: number, seat: number, item: ThrowItem) => void;
  onError?: (text: string) => void;
  /** Someone seated started the game over (their name). */
  onRestarted?: (name: string) => void;
  /** The open "start over" request changed (null: none), with why it was dropped when it was. */
  onResetReq?: (req: ResetRequest | null, ended?: { reason: ResetEnd; name: string }) => void;
  /** The house removed this table (or the whole house). No reconnecting after this. */
  onClosed?: () => void;
  /** The table server understands table frames (its welcome says so); an older one gets JSON. */
  private bin = false;
  private visiting = false;
  private readonly link = new LiveSocket({
    initialMs: 600,
    maxMs: 10_000,
    onOpen: () => {
      this.bin = false;
      this.online.value = true;
    },
    onMessage: (data) => {
      const message = typeof data === 'string' ? readMessage<ServerMsg<V>>(data) : null;
      if (message) this.handle(message);
    },
    onRelease: () => {
      this.online.value = false;
    },
    // removed from the house, or signed out: the table would refuse, and the house's own connection says why
    retry: (code) => {
      if (this.visiting) {
        this.onError?.('การเชื่อมต่อโต๊ะของแขกสิ้นสุดแล้ว');
        this.onClosed?.();
        return false;
      }
      return code !== 4003 && code !== CLOSE_SIGNED_OUT;
    },
  });

  constructor(
    readonly house: string,
    readonly table: string,
  ) {}

  connect() {
    trackEvent('game_open', { game: this.table.replace(/-\d+$/, '') });
    const code = new URLSearchParams(location.search).get('visit');
    this.visiting = !!code;
    const suffix = code ? `&visit=${encodeURIComponent(code)}` : '';
    this.link.connect(`/api/houses/${this.house}/tables/${this.table}/ws?bin=1${suffix}`);
  }

  close() {
    this.link.close();
  }

  send(msg: Out) {
    const ws = this.link.open;
    if (ws) ws.send(this.bin ? encodeTable(msg) : JSON.stringify({ v: 1, ...msg }));
    else this.onError?.('กำลังเชื่อมต่อโต๊ะอีกครั้ง รอสักครู่');
  }

  private handle(m: ServerMsg<V>) {
    switch (m.t) {
      case 'welcome':
        // A proxy can complete the HTTP upgrade without the table ever answering.
        this.link.ready();
        this.you.value = m.you;
        this.bin = m.bin === true;
        return;
      case 'closed':
      case 'deleted':
        this.close();
        this.onClosed?.();
        return;
      case 'state':
        this.view.value = m.view;
        return;
      case 'chats':
        this.chat.value = m.msgs;
        return;
      case 'chat':
        if (!this.chat.value.some((x) => x.id === m.msg.id)) this.chat.value = [...this.chat.value, m.msg].slice(-100);
        return;
      case 'say':
        this.onSay?.(m.seat, m.text);
        return;
      case 'throw':
        this.onThrow?.(m.from, m.seat, m.item);
        return;
      case 'restarted':
        this.onRestarted?.(m.name);
        return;
      case 'resetreq':
        this.onResetReq?.(m.req, m.ended);
        return;
      case 'error':
        this.onError?.(ERRORS[m.code] ?? m.message);
        return;
    }
  }
}
