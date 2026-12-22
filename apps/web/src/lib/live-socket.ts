/** One live socket per screen. Never replay user actions after a reconnect. */
interface SocketOptions {
  initialMs: number;
  maxMs: number;
  onAttempt?(): void;
  onOpen(ws: WebSocket): void;
  onMessage(data: string | ArrayBuffer): void;
  /** Release pending work on replacement or loss. */
  onRelease(): void;
  /** Returns false for a terminal close (e.g. a removed house member). */
  retry(code?: number): boolean;
}

const CONNECT_MS = 25_000;

export class LiveSocket {
  private current: WebSocket | null = null;
  /** The socket's address, asked again for every attempt (empty while closed). */
  private path: string | (() => string) = '';
  private timer?: ReturnType<typeof setTimeout>;
  private delay = 0;

  constructor(private readonly options: SocketOptions) {}

  get open() {
    return this.current?.readyState === WebSocket.OPEN ? this.current : null;
  }

  get connecting() {
    return this.current?.readyState === WebSocket.CONNECTING;
  }

  /** A silently dead socket may never deliver a browser close event. */
  expire(ws: WebSocket) {
    if (this.current === ws) this.dropped();
  }

  connect(path: string | (() => string)) {
    this.close();
    this.path = path;
    this.attempt();
  }

  /** The application handshake succeeded. A failed attempt keeps its backoff. */
  ready() {
    clearTimeout(this.timer);
    this.delay = this.options.initialMs;
  }

  close() {
    this.path = '';
    this.release();
    this.delay = this.options.initialMs;
  }

  private release() {
    clearTimeout(this.timer);
    window.removeEventListener('offline', this.offline);
    window.removeEventListener('online', this.online);
    const ws = this.current;
    if (!ws) return;
    this.current = null;
    ws.onopen = ws.onmessage = ws.onclose = null;
    if (ws.readyState <= WebSocket.OPEN) ws.close(1000);
    this.options.onRelease();
  }

  private readonly offline = () => this.dropped();

  private readonly online = () => {
    // A page taking care of its own wake-up can replace this attempt before the timer fires.
    this.timer = setTimeout(() => this.attempt(), Math.random() * this.options.initialMs);
  };

  private dropped(code?: number) {
    this.release();
    if (!this.path || !this.options.retry(code)) return;
    if (navigator.onLine === false) {
      window.addEventListener('online', this.online, { once: true });
      return;
    }
    // Keep the jitter even at the ceiling so a fleet of clients never retries in lockstep.
    const upper = Math.min(this.options.maxMs, this.delay * 1.25);
    const wait = upper * (0.6 + 0.4 * Math.random());
    this.delay = Math.min(this.options.maxMs, this.delay * 2);
    this.timer = setTimeout(() => this.attempt(), wait);
  }

  private attempt() {
    if (!this.path) return;
    if (navigator.onLine === false) return this.dropped();
    let ws: WebSocket;
    try {
      this.options.onAttempt?.();
      ws = new WebSocket(
        `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${typeof this.path === 'function' ? this.path() : this.path}`,
      );
    } catch {
      this.dropped();
      return;
    }
    this.current = ws;
    ws.binaryType = 'arraybuffer';
    window.addEventListener('offline', this.offline);
    this.timer = setTimeout(() => this.expire(ws), CONNECT_MS);
    ws.onopen = () => {
      if (this.current === ws) this.options.onOpen(ws);
    };
    ws.onmessage = (e) => {
      if (this.current === ws) this.options.onMessage(e.data);
    };
    ws.onclose = (e) => {
      if (this.current === ws) this.dropped(e.code);
    };
  }
}

/** Ignore broken JSON or a protocol envelope this client cannot read. */
export function readMessage<T extends { v: 1; t: string }>(data: string): T | null {
  try {
    const message = JSON.parse(data) as T | null;
    return message?.v === 1 && typeof message.t === 'string' ? message : null;
  } catch {
    return null;
  }
}
