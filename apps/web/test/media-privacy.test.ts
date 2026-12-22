import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalMedia, mediaDuration } from '../src/lib/media';
import { mediaNotice } from '../src/lib/media-notice';
import { MediaPrivacy } from '../src/lib/media-privacy';
import { toasts } from '../src/lib/store';

vi.mock('../src/lib/media-notice', () => ({ mediaNotice: vi.fn() }));

const minute = 60;
const tick = (seconds: number) => vi.advanceTimersByTime(seconds * 1000);
const event = (name: string) => window.dispatchEvent(new Event(name));
const dismiss = vi.fn();
let hidden = false;
function visibility(hide: boolean) {
  hidden = hide;
  document.dispatchEvent(new Event('visibilitychange'));
}

// Use LocalMedia's real on/off and lease logic. Only the physical captures and OS notices are fakes.
class Track extends EventTarget {
  enabled = true;
  readyState = 'live';
  stop() {
    this.readyState = 'ended';
  }
}
const tracks: Track[] = [];
async function open() {
  const track = new Track();
  tracks.push(track);
  return { getAudioTracks: () => [track], getVideoTracks: () => [track] };
}

let cleanup: () => void;
function visit(audience: number[] | null = [4242]) {
  const media = new LocalMedia();
  const guard = new MediaPrivacy(media);
  const room = { audience, call: false, meeting: false, hearingSpeech: false };
  const stop = guard.watch(() => room);
  cleanup = () => {
    stop();
    media.stopAll();
  };
  return { media, guard, room, stop, reminder: () => guard.reminder.value };
}

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 });
  localStorage.clear();
  tracks.length = 0;
  toasts.value = [];
  hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  vi.spyOn(document, 'hasFocus').mockReturnValue(true);
  vi.mocked(mediaNotice).mockReturnValue(dismiss);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: open, getDisplayMedia: open },
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

describe('device controls', () => {
  it('loads safe defaults, persists only level and notification opt-in, and stays dormant without devices', () => {
    localStorage.setItem('tw-media-protection', '"unexpected"');
    localStorage.setItem('tw-media-notices', '"true"');
    const { guard, media, reminder } = visit();
    expect(guard.level.value).toBe('general');
    expect(guard.notices.value).toBe(false);
    expect(guard.count.value).toBeNull();
    guard.roomChanged();
    guard.away();
    guard.choose('recommended');
    guard.away();
    expect(reminder()).toBeNull();
    expect(toasts.value).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    guard.setNotices(true);
    expect(new MediaPrivacy(media).notices.value).toBe(true);
    expect(new MediaPrivacy(media).level.value).toBe('recommended');
    guard.choose('general');
    expect(new MediaPrivacy(media).level.value).toBe('general');
    guard.choose('high');
    expect(new MediaPrivacy(media).level.value).toBe('high');
    expect(localStorage.length).toBe(2);
  });

  it('stops selected tracks, clears the last alert and keeps no timer after closing the last device', async () => {
    const { media, guard, reminder } = visit();
    guard.choose('recommended');
    await media.setMic(true);
    const start = Date.now();
    tick(5);
    await media.setCam(true);
    await media.setShare(true);
    expect(guard.active()).toEqual(['mic', 'cam', 'share']);
    expect(media.startedAt('mic')).toBe(start);
    expect(media.startedAt('cam')).toBe(start + 5000);
    expect(mediaDuration(Date.now() - start)).toBe('00:05');
    expect(mediaDuration(3_661_500)).toBe('1:01:01');
    expect(mediaDuration(-1)).toBe('00:00');
    // the mic is only muted (the capture stays open, so turning it on again does not cut other voices)
    guard.off('mic');
    expect(media.mic.value).toBe(false);
    expect(guard.active()).toEqual(['cam', 'share']);
    expect(tracks.map((t) => t.readyState)).toEqual(['live', 'live', 'live']);
    guard.off('cam');
    expect(guard.active()).toEqual(['share']);
    guard.roomChanged();
    expect(reminder()?.reason).toBe('room');
    guard.off('share');
    expect(tracks.slice(1).every((t) => t.readyState === 'ended')).toBe(true);
    expect(media.startedAt('share')).toBe(0);
    expect(reminder()).toBeNull();
    expect(guard.count.value).toBeNull();
    // the muted mic still holds its own level meter; once it is let go nothing is left running
    media.releaseMic();
    expect(tracks[0]!.readyState).toBe('ended');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels pending device prompts at a boundary and releases everything on a break', async () => {
    const { media, guard } = visit();
    guard.choose('recommended');
    await media.setCam(true);
    const pending = [media.setMic(true), media.setShare(true)];
    media.cancelInactive();
    await Promise.all(pending);
    expect(guard.active()).toEqual(['cam']);
    expect(tracks.map((t) => t.readyState)).toEqual(['live', 'ended', 'ended']);
    const next = [media.setMic(true), media.setShare(true)];
    guard.away();
    await Promise.all(next);
    expect(guard.active()).toEqual([]);
    expect(tracks.every((t) => t.readyState === 'ended')).toBe(true);
    expect(toasts.value.at(-1)?.text).toContain('พัก');
  });
});

describe('inactivity and protection levels', () => {
  it('defaults to general, waits 15 minutes even alone, only suggests closing, and asks on a break', async () => {
    const { media, guard, reminder } = visit([]);
    expect(guard.level.value).toBe('general');
    await media.setMic(true);
    guard.roomChanged();
    tick(15 * minute - 1);
    expect(reminder()).toBeNull();
    tick(1);
    expect(reminder()).toMatchObject({ reason: 'idle', deadline: 0 });
    tick(5 * minute);
    expect(media.mic.value).toBe(true);
    guard.acknowledge();
    guard.away();
    expect(reminder()?.reason).toBe('away');
    expect(media.mic.value).toBe(true);
  });

  it.each([
    ['recommended', 5, 60],
    ['high', 2, 30],
  ] as const)(
    '%s starts from the latest activity and waits for an explicit answer during the countdown',
    async (level, minutes, countdown) => {
      const { media, guard, reminder } = visit();
      guard.choose(level);
      await media.setCam(true);
      tick(50);
      event('keydown');
      tick(minutes * minute - 1);
      expect(reminder()).toBeNull();
      tick(1);
      const deadline = Date.now() + countdown * 1000;
      expect(reminder()).toMatchObject({ reason: 'idle', deadline });
      event('pointerdown');
      tick(countdown - 1);
      expect(reminder()?.deadline).toBe(deadline);
      expect(media.cam.value).toBe(true);
      tick(1);
      expect(media.cam.value).toBe(false);
      expect(reminder()).toBeNull();
      expect(tracks[0]?.readyState).toBe('ended');
    },
  );

  it.each(['high', 'recommended'] as const)(
    'counts two-way conversation before the %s idle deadline',
    async (level) => {
      const { media, guard, room, reminder } = visit();
      guard.choose(level);
      await media.setMic(true);
      for (let i = 0; i < 8; i++) {
        media.level.value = 0.5;
        tick(10);
        media.level.value = 0;
        tick(15);
        room.hearingSpeech = true;
        tick(5);
        room.hearingSpeech = false;
        tick(20);
      }
      expect(reminder()).toBeNull();
      expect(media.mic.value).toBe(true);
      // An unattended remote speaker cannot keep the input alive. Once shown, the warning needs an explicit answer.
      room.hearingSpeech = true;
      tick((level === 'high' ? 2 : 5) * minute);
      expect(reminder()?.reason).toBe('idle');
      media.level.value = 0.5;
      tick(minute);
      expect(media.mic.value).toBe(false);
    },
  );

  it('does not extend the timer for background audio or for noise on one side', async () => {
    const { media, guard, room, reminder } = visit();
    guard.choose('high');
    await media.setMic(true);
    media.level.value = 0.5;
    tick(minute);
    visibility(true);
    room.hearingSpeech = true;
    tick(minute);
    expect(reminder()?.reason).toBe('idle');
    tick(30);
    expect(media.mic.value).toBe(false);
  });

  it('does not cut a call or meeting off, even if it starts just as an idle deadline expires', async () => {
    const { media, guard, room, reminder } = visit();
    guard.choose('recommended');
    await media.setMic(true);
    tick(6 * minute - 1);
    room.call = true;
    tick(1);
    expect(reminder()?.deadline).toBe(0);
    room.meeting = true;
    room.call = false;
    tick(2 * minute);
    expect(media.mic.value).toBe(true);
    expect(reminder()?.deadline).toBe(0);
    room.meeting = false;
    tick(1);
    expect(reminder()?.deadline).toBe(Date.now() + 60_000);
  });

  it('keeps presentations running while idle and offers a five-minute snooze', async () => {
    const { media, guard, reminder } = visit();
    guard.choose('recommended');
    await media.setShare(true);
    tick(6 * minute);
    expect(reminder()).toMatchObject({ reason: 'idle', deadline: 0 });
    guard.acknowledge(true);
    tick(4 * minute);
    event('wheel');
    tick(minute - 1);
    expect(reminder()).toBeNull();
    tick(1);
    expect(reminder()?.text).toContain('5 นาที');
    expect(media.share.value).toBe(true);
  });
});

describe('who can hear or see me', () => {
  it('ignores reconnects, distinguishes the last attendee from a new listener and expires brief warnings', async () => {
    const { media, room, guard, reminder } = visit(null);
    guard.choose('recommended');
    room.meeting = true;
    await media.setMic(true);
    tick(90);
    expect(guard.count.value).toBeNull();
    expect(reminder()).toBeNull();
    room.audience = [1];
    tick(1);
    expect(reminder()).toBeNull();
    room.audience = [1, 2];
    tick(1);
    expect(reminder()?.reason).toBe('joined');
    expect(guard.count.value).toBe(2);
    tick(9);
    expect(reminder()).toBeNull();
    room.audience = [];
    tick(1);
    expect(reminder()?.reason).toBe('last');
    tick(minute - 1);
    expect(reminder()).toBeNull();
    tick(1);
    expect(reminder()).toMatchObject({ reason: 'alone', deadline: Date.now() + 60_000 });
    tick(59);
    room.audience = [3];
    tick(1);
    expect(reminder()?.reason).toBe('joined');
    expect(media.mic.value).toBe(true);
  });

  it('cancels an alone countdown on disconnect and starts over on acknowledgement', async () => {
    const { guard, media, room, reminder } = visit([]);
    guard.choose('recommended');
    await media.setCam(true);
    tick(minute);
    expect(reminder()?.reason).toBe('alone');
    room.audience = null;
    tick(minute);
    expect(reminder()).toBeNull();
    room.audience = [];
    tick(1 + minute);
    guard.acknowledge();
    tick(minute - 1);
    expect(reminder()).toBeNull();
    tick(1);
    expect(reminder()?.reason).toBe('alone');
    guard.roomChanged();
    expect(reminder()?.reason).toBe('alone');
    expect(toasts.value.at(-1)?.text).toContain('เปลี่ยนพื้นที่');
    tick(minute);
    expect(media.cam.value).toBe(false);
  });

  it('ends a presentation left alone for a minute and the full answer period, even in a meeting', async () => {
    const { guard, media, room, reminder } = visit([]);
    guard.choose('recommended');
    room.meeting = true;
    await media.setMic(true);
    await media.setCam(true);
    await media.setShare(true);
    tick(minute);
    expect(reminder()).toMatchObject({ reason: 'alone', deadline: Date.now() + 60_000 });
    tick(minute - 1);
    expect(guard.active()).toHaveLength(3);
    tick(1);
    expect(tracks.every((t) => t.readyState === 'ended')).toBe(true);
    expect(guard.active()).toEqual([]);
  });
});

describe('leaving the tab', () => {
  it('releases push-to-talk, reminds once after three minutes and clears the OS copy on return', async () => {
    const { media, guard, reminder } = visit();
    guard.setNotices(true);
    await media.setMic(true);
    media.setPushToTalk(true);
    media.talk(true);
    expect(media.rawTrack?.enabled).toBe(true);
    event('blur');
    expect(media.rawTrack?.enabled).toBe(false);
    tick(10);
    visibility(true);
    tick(3 * minute - 11);
    expect(mediaNotice).not.toHaveBeenCalled();
    tick(1);
    expect(reminder()?.reason).toBe('background');
    expect(mediaNotice).toHaveBeenCalledWith(expect.stringContaining('ไมค์'));
    expect(vi.mocked(mediaNotice).mock.calls[0]?.[0]).not.toContain('4242');
    event('focus');
    tick(10);
    expect(mediaNotice).toHaveBeenCalledOnce();
    expect(dismiss).not.toHaveBeenCalled();
    visibility(false);
    expect(dismiss).toHaveBeenCalledOnce();
    expect(reminder()?.reason).toBe('return');
    event('focus');
    expect(dismiss).toHaveBeenCalledOnce();
    tick(9);
    expect(reminder()).toBeNull();
  });

  it('only notifies when opted in, includes the deadline and closes notices when disabled or unmounted', async () => {
    const { media, guard, stop, reminder } = visit();
    guard.choose('recommended');
    hidden = true;
    await media.setCam(true);
    tick(3 * minute);
    expect(reminder()?.reason).toBe('background');
    expect(mediaNotice).not.toHaveBeenCalled();
    guard.setNotices(true);
    guard.acknowledge();
    tick(3 * minute);
    expect(mediaNotice).toHaveBeenCalledOnce();
    guard.setNotices(false);
    expect(dismiss).toHaveBeenCalledOnce();
    guard.setNotices(true);
    tick(2 * minute);
    expect(mediaNotice).toHaveBeenLastCalledWith(expect.stringMatching(/กล้อง.*60 วินาที/));
    dismiss.mockClear();
    stop();
    expect(dismiss).toHaveBeenCalledOnce();
    expect(reminder()).toBeNull();
    tick(minute);
    expect(media.cam.value).toBe(true);
  });

  it('detects resuming after a frozen timer even without a visibility event', async () => {
    const { media, reminder } = visit();
    await media.setCam(true);
    vi.setSystemTime(Date.now() + 31_000);
    tick(1);
    expect(reminder()?.reason).toBe('return');
    tick(9);
    event('blur');
    tick(5);
    event('focus');
    expect(reminder()).toBeNull();
  });
});

it.each([
  ['share', 15],
  ['cam', 30],
] as const)('checks %s after %i minutes of continued use and renews on acknowledgement', async (kind, minutes) => {
  const { media, guard, reminder } = visit();
  if (kind === 'cam') await media.setCam(true);
  else await media.setShare(true);
  const stayActive = () => {
    for (let i = 1; i < minutes; i++) {
      tick(minute);
      event('pointermove');
    }
    tick(minute - 1);
  };
  stayActive();
  expect(reminder()).toBeNull();
  tick(1);
  expect(reminder()?.reason).toBe(kind);
  guard.acknowledge();
  await media.setMic(true);
  guard.off('mic');
  stayActive();
  expect(reminder()).toBeNull();
  tick(1);
  expect(reminder()?.reason).toBe(kind);
});
