import { signal } from '@preact/signals';
import type { DummyView, PokView } from '@tangwong/games';
import type { DummyClientMsg, TableClientMsg, ThrowItem } from '@tangwong/protocol';

type WithoutV<T> = T extends unknown ? Omit<T, 'v'> : never;
export type TableOut = WithoutV<TableClientMsg>;
export type DummyOut = WithoutV<DummyClientMsg>;

type ServerMsg<V> =
  | { v: 1; t: 'welcome'; you: string }
  | { v: 1; t: 'closed' }
  | { v: 1; t: 'deleted' }
  | { v: 1; t: 'state'; view: V }
  | { v: 1; t: 'say'; seat: number; text: string }
  | { v: 1; t: 'throw'; from: number; seat: number; item: ThrowItem }
  | { v: 1; t: 'error'; code: string; message: string };

const ERRORS: Record<string, string> = {
  not_your_turn: 'ยังไม่ถึงตาคุณ',
  seat_taken: 'มีคนนั่งที่นี่แล้ว',
  not_seated: 'ต้องนั่งที่โต๊ะก่อน',
  already_seated: 'คุณนั่งอยู่แล้ว',
  insufficient: 'ชิปไม่พอ ลองรับเงินเดือนรายวันก่อน',
  no_chips: 'ชิปไม่พอ ลองรับเงินเดือนรายวันก่อน',
  rate_limited: 'กดเร็วเกินไป',
};

/** Live connection to one game table. The server is authoritative; this only mirrors the player view. */
export class GameConnection<V, Out extends { t: string }> {
  readonly view = signal<V | null>(null);
  readonly you = signal<string>('');
  readonly online = signal(false);
  onSay?: (seat: number, text: string) => void;
  onThrow?: (from: number, seat: number, item: ThrowItem) => void;
  onError?: (text: string) => void;
  /** The house removed this table (or the whole house). No reconnecting after this. */
  onClosed?: () => void;
  private ws: WebSocket | null = null;
  private stopped = false;
  private retries = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly house: string,
    readonly table: string,
  ) {}

  connect() {
    this.stopped = false;
    const ws = new WebSocket(
      `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/houses/${this.house}/tables/${this.table}/ws`,
    );
    this.ws = ws;
    ws.onopen = () => {
      this.online.value = true;
      this.retries = 0;
    };
    ws.onmessage = (e) => this.handle(JSON.parse(String(e.data)) as ServerMsg<V>);
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.online.value = false;
      this.ws = null;
      if (this.stopped) return;
      const delay = Math.min(10_000, 600 * 2 ** this.retries) * (0.75 + Math.random() * 0.5);
      this.retries += 1;
      this.timer = setTimeout(() => this.connect(), delay);
    };
  }

  close() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.ws?.close(1000);
    this.ws = null;
  }

  send(msg: Out) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ v: 1, ...msg }));
    else this.onError?.('กำลังต่อโต๊ะใหม่ ลองอีกครั้ง');
  }

  private handle(m: ServerMsg<V>) {
    switch (m.t) {
      case 'welcome':
        this.you.value = m.you;
        return;
      case 'closed':
      case 'deleted':
        if (this.stopped) return;
        this.close();
        this.onClosed?.();
        return;
      case 'state':
        this.view.value = m.view;
        return;
      case 'say':
        this.onSay?.(m.seat, m.text);
        return;
      case 'throw':
        this.onThrow?.(m.from, m.seat, m.item);
        return;
      case 'error':
        this.onError?.(ERRORS[m.code] ?? m.message);
        return;
    }
  }
}

/** Pok Deng table (TableDO). */
export class TableConnection extends GameConnection<PokView, TableOut> {}
/** Dummy table (DummyDO). */
export class DummyConnection extends GameConnection<DummyView, DummyOut> {}
