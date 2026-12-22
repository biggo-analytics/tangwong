import { effect, signal, untracked } from '@preact/signals';
import { type LocalMedia, type MediaKind, mediaKinds } from './media';
import { mediaNotice } from './media-notice';
import { toast } from './store';
import { storeGet, storeSet } from './util';

const MIN = 60_000;
export const guardLevels = {
  general: { name: 'ทั่วไป', idle: 15, countdown: 0 },
  recommended: { name: 'แนะนำ', idle: 5, countdown: 60 },
  high: { name: 'ความเป็นส่วนตัวสูง', idle: 2, countdown: 30 },
} as const;
export type GuardLevel = keyof typeof guardLevels;
const levelKey = 'tw-media-protection';
const noticesKey = 'tw-media-notices';
export const deviceNames = { mic: 'ไมค์', cam: 'กล้อง', share: 'แชร์จอ' };

type Context = {
  /** Session ids only, never stored or included in a system notification. Null while reconnecting. */
  audience: number[] | null;
  meeting: boolean;
  call: boolean;
  /** Existing speaking indicator for an audible peer in this room. No audio samples are passed to the guard. */
  hearingSpeech?: boolean;
};
type Reason = 'alone' | 'idle' | 'background' | 'cam' | 'share' | 'away' | 'return' | 'room' | 'joined' | 'last';
type Reminder = { reason: Reason; text: string; deadline: number; until: number };

function readLevel(): GuardLevel {
  const level = storeGet<unknown>(levelKey, null);
  return level === 'recommended' || level === 'high' ? level : 'general';
}

/** One guard per house visit. Only preferences survive leaving. Times are wall-clock times
 * because hidden tabs may be throttled or frozen. No audio, image or keyboard contents are read. */
export class MediaPrivacy {
  readonly level = signal(readLevel());
  readonly notices = signal(storeGet<boolean>(noticesKey, false) === true);
  readonly settings = signal(false);
  readonly reminder = signal<Reminder | null>(null);
  readonly now = signal(Date.now());
  readonly count = signal<number | null>(null);
  private peers: number[] | null = null;
  private aloneSince = 0;
  private lastActivity = 0;
  private lastLocalVoice = 0;
  private lastPeerVoice = 0;
  private awaySince = 0;
  private backgroundSent = false;
  private snoozeUntil = 0;
  private previousStart = { cam: 0, share: 0 };
  private nextCheck = { cam: 0, share: 0 };
  private closeNotice?: () => void;

  constructor(readonly media: LocalMedia) {}

  active() {
    return mediaKinds.filter((kind) => this.media[kind].value);
  }

  choose(level: GuardLevel) {
    this.level.value = level;
    storeSet(levelKey, level);
    this.acknowledge();
  }

  setNotices(on: boolean) {
    this.notices.value = on;
    storeSet(noticesKey, on);
    if (!on) this.closeNotice?.();
  }

  /**
   * One device off. The mic is only muted, like the mic button: letting the capture go and opening it again makes the
   * system switch audio modes, which cuts everyone else's voice for a moment. "ปิดทั้งหมด" and the automatic stops
   * still release it.
   */
  off(kind: MediaKind) {
    if (kind === 'mic') void this.media.setMic(false);
    else if (kind === 'cam') void this.media.setCam(false);
    else void this.media.setShare(false);
  }

  private clear() {
    this.reminder.value = null;
    this.closeNotice?.();
    this.closeNotice = undefined;
  }

  private show(reason: Reason, text: string, countdown = 0, brief = false) {
    const now = Date.now();
    if (brief && this.reminder.peek()) {
      toast(text, 5000);
      return;
    }
    this.clear();
    this.reminder.value = {
      reason,
      text,
      deadline: countdown ? now + countdown * 1000 : 0,
      until: brief ? now + 9000 : 0,
    };
    if (this.awaySince && this.notices.peek()) {
      const devices = this.active()
        .map((k) => deviceNames[k])
        .join(' · ');
      this.closeNotice = mediaNotice(`${text} (${devices})${countdown ? ` จะปิดใน ${countdown} วินาที` : ''}`);
    }
  }

  acknowledge(snooze = false) {
    const now = Date.now();
    const reason = this.reminder.peek()?.reason;
    this.clear();
    this.lastActivity = now;
    this.snoozeUntil = snooze ? now + 5 * MIN : 0;
    if (this.aloneSince) this.aloneSince = now;
    if (reason === 'cam' || reason === 'share') this.nextCheck[reason] = now + (reason === 'cam' ? 30 : 15) * MIN;
    if (this.awaySince) {
      this.awaySince = now;
      this.backgroundSent = false;
    }
  }

  away() {
    if (this.level.peek() === 'general') {
      if (this.active().length) this.show('away', 'คุณกำลังพัก ต้องการปิดอุปกรณ์ที่เปิดอยู่ไหม');
      return;
    }
    this.stop('หยุดส่งเสียง ภาพ และการแชร์จอเมื่อพักแล้ว');
  }

  stop(message: string) {
    const live = this.active().length > 0;
    this.media.stopBroadcast();
    if (live) toast(message, 4500);
  }

  roomChanged() {
    if (this.level.peek() !== 'general' && this.active().length)
      this.show('room', 'เปลี่ยนพื้นที่แล้ว คนในบริเวณนี้อาจได้ยินหรือเห็นคุณ', 0, true);
  }

  private activity = () => {
    this.lastActivity = Date.now();
    // A countdown requires an explicit answer. Pointer movement must not discard a pending click.
  };

  private background = () => {
    this.media.talk(false);
    this.awaySince ||= Date.now();
  };

  private returned = () => {
    if (document.hidden) return;
    const elapsed = this.awaySince ? Date.now() - this.awaySince : 0;
    this.awaySince = 0;
    this.backgroundSent = false;
    this.closeNotice?.();
    this.closeNotice = undefined;
    if (this.reminder.peek()?.reason === 'background') this.clear();
    if (elapsed >= 30_000 && !this.reminder.peek()) this.show('return', 'กลับมาแล้ว ตรวจสอบอุปกรณ์ที่ยังเปิดอยู่', 0, true);
  };

  private visibility = () => (document.hidden ? this.background() : this.returned());

  /** No timer or activity listeners while all three devices are off. */
  watch(context: () => Context) {
    return effect(() => {
      const active = this.active();
      return untracked(() => {
        if (!active.length) return;
        const now = Date.now();
        this.now.value = this.lastActivity = now;
        this.snoozeUntil = 0;
        this.awaySince = document.hidden || !document.hasFocus() ? now : 0;
        this.backgroundSent = false;
        this.peers = null;
        this.lastLocalVoice = this.lastPeerVoice = 0;
        this.aloneSince = 0;
        for (const kind of ['cam', 'share'] as const) {
          const start = this.media.startedAt(kind);
          if (this.previousStart[kind] !== start) this.nextCheck[kind] = start + (kind === 'cam' ? 30 : 15) * MIN;
          this.previousStart[kind] = start;
        }
        const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'];
        for (const event of events) window.addEventListener(event, this.activity, { passive: true, capture: true });
        window.addEventListener('blur', this.background);
        window.addEventListener('focus', this.returned);
        document.addEventListener('visibilitychange', this.visibility);
        this.tick(context());
        const timer = setInterval(() => this.tick(context()), 1000);
        return () => {
          clearInterval(timer);
          this.clear();
          this.count.value = null;
          for (const event of events) window.removeEventListener(event, this.activity, true);
          window.removeEventListener('blur', this.background);
          window.removeEventListener('focus', this.returned);
          document.removeEventListener('visibilitychange', this.visibility);
        };
      });
    });
  }

  private tick({ audience, meeting, call, hearingSpeech }: Context) {
    const now = Date.now();
    const previousTick = this.now.peek();
    this.now.value = now;
    const level = guardLevels[this.level.peek()];
    const alert = this.reminder.peek();
    const last = this.peers;
    this.peers = audience;
    this.count.value = audience?.length ?? null;
    const alone = audience?.length === 0;
    const protectedSession = meeting || call || this.media.share.peek();
    if (alone) this.aloneSince ||= now;
    else this.aloneSince = 0;

    // While the room is in front, count a two-way exchange as activity before the idle warning.
    // Neither unattended background noise nor a remote speaker alone should keep an open mic alive.
    if (
      level.countdown &&
      !protectedSession &&
      !alert?.deadline &&
      !this.awaySince &&
      audience?.length &&
      this.media.transmitting.peek()
    ) {
      if (this.media.loud.peek()) this.lastLocalVoice = now;
      if (hearingSpeech) this.lastPeerVoice = now;
      if (
        this.lastLocalVoice &&
        this.lastPeerVoice &&
        now - Math.min(this.lastLocalVoice, this.lastPeerVoice) <= 30_000
      ) {
        this.lastActivity = now;
        this.lastLocalVoice = this.lastPeerVoice = 0;
      }
    } else this.lastLocalVoice = this.lastPeerVoice = 0;

    // Re-check eligibility before closing anything. A peer may have joined during a countdown.
    if (
      alert &&
      ((alert.until && now >= alert.until) ||
        ((alert.reason === 'alone' || alert.reason === 'last') && !alone) ||
        (alert.reason === 'idle' && alert.deadline && protectedSession))
    )
      this.clear();
    else if (alert?.deadline && now >= alert.deadline) {
      this.stop('ปิดอุปกรณ์ทั้งหมดแล้ว เพราะไม่ได้ตอบกลับ');
      return;
    }

    if (audience && last && audience.some((sid) => !last.includes(sid)))
      this.show('joined', `มีคนเข้ามาเพิ่ม ตอนนี้มี ${audience.length} คนที่อาจได้ยินหรือเห็นคุณ`, 0, true);
    if (alone && last?.length && meeting && level.countdown)
      this.show('last', 'คนอื่นออกจากห้องประชุมหมดแล้ว ตรวจสอบอุปกรณ์ของคุณ', 0, true);

    if (now < this.snoozeUntil) return;
    const due = this.snoozeUntil > 0;
    this.snoozeUntil = 0;
    const current = this.reminder.peek();
    if (level.countdown && alone && now - this.aloneSince >= MIN) {
      if (current?.reason !== 'alone') this.show('alone', 'ไม่มีคนอื่นในวงสนทนามา 1 นาทีแล้ว', level.countdown);
      return;
    }
    if (current?.reason === 'idle' || now - this.lastActivity >= level.idle * MIN) {
      if (current?.reason !== 'idle' || (!current.deadline && level.countdown && !protectedSession))
        this.show('idle', `ไม่ได้ใช้งานตั้งวงมา ${level.idle} นาทีแล้ว ยังอยู่ไหม`, protectedSession ? 0 : level.countdown);
      return;
    }
    if (this.awaySince && !this.backgroundSent && now - this.awaySince >= 3 * MIN) {
      this.backgroundSent = true;
      this.show('background', 'คุณออกจากหน้าตั้งวงมา 3 นาทีแล้ว อุปกรณ์ยังเปิดอยู่');
      return;
    }
    if (due) return this.show('return', 'ครบ 5 นาทีแล้ว ยังต้องการเปิดอุปกรณ์อยู่ไหม');
    if (current && !current.until) return;
    for (const kind of ['share', 'cam'] as const) {
      if (this.media[kind].peek() && now >= this.nextCheck[kind]) {
        this.show(kind, kind === 'share' ? 'ยังต้องการแชร์จอต่อไหม' : 'ยังต้องการเปิดกล้องต่อไหม');
        return;
      }
    }
    if (!current && now - previousTick > 30_000 && !document.hidden)
      this.show('return', 'กลับมาแล้ว ตรวจสอบอุปกรณ์ที่ยังเปิดอยู่', 0, true);
  }
}
