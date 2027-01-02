import { describe, expect, it } from 'vitest';
import {
  type BatchRow,
  batchDue,
  batchMessage,
  batchText,
  batchWake,
  PUSH_GAP_MS,
  previewOf,
  pushEndpointOk,
} from '../src/push';

const T0 = Date.UTC(2026, 11, 3, 12, 0, 0);
const MIN = 60_000;

describe('push batching', () => {
  it('pushes the first message at once', () => {
    expect(batchMessage(undefined, T0)).toEqual({ send: true, row: { last: T0, pending: 0, total: 1 } });
  });

  it('counts the next ones inside the window instead of pushing them', () => {
    let row = batchMessage(undefined, T0).row;
    for (const [i, t] of [T0 + 10_000, T0 + MIN, T0 + PUSH_GAP_MS - 1].entries()) {
      const r = batchMessage(row, t);
      expect(r.send).toBe(false);
      expect(r.row).toEqual({ last: T0, pending: i + 1, total: i + 2 });
      row = r.row;
    }
    expect(batchDue(row, T0 + PUSH_GAP_MS - 1)).toBe(false);
    expect(batchWake([row])).toBe(T0 + PUSH_GAP_MS);
    // the window ends: the counted ones go out together
    expect(batchDue(row, T0 + PUSH_GAP_MS)).toBe(true);
  });

  it('never sends twice for one key within the window, however many messages come', () => {
    let row: BatchRow | undefined;
    const sent: number[] = [];
    // a message every 20 seconds for 20 minutes; the house wakes at every batchWake and flushes what is due
    for (let t = T0; t < T0 + 20 * MIN; t += 20_000) {
      if (row && batchDue(row, t)) {
        sent.push(t);
        row = { last: t, pending: 0, total: row.total };
      }
      const r = batchMessage(row, t);
      if (r.send) sent.push(t);
      row = r.row;
    }
    for (let i = 1; i < sent.length; i++) expect(sent[i]! - sent[i - 1]!).toBeGreaterThanOrEqual(PUSH_GAP_MS);
    expect(sent.length).toBe(Math.ceil((20 * MIN) / PUSH_GAP_MS));
    expect(row!.total).toBe(60);
  });

  it('after a quiet window the next message goes out at once and carries the ones still counted', () => {
    const counted: BatchRow = { last: T0, pending: 2, total: 3 };
    expect(batchMessage(counted, T0 + PUSH_GAP_MS + 5)).toEqual({
      send: true,
      row: { last: T0 + PUSH_GAP_MS + 5, pending: 0, total: 4 },
    });
  });

  it('wakes at the earliest window end among rows with something counted', () => {
    expect(batchWake([])).toBeNull();
    expect(batchWake([{ last: T0, pending: 0, total: 1 }])).toBeNull();
    expect(
      batchWake([
        { last: T0 + MIN, pending: 1, total: 2 },
        { last: T0, pending: 0, total: 5 },
        { last: T0 + 30_000, pending: 3, total: 4 },
      ]),
    ).toBe(T0 + 30_000 + PUSH_GAP_MS);
  });

  it('says how many messages are waiting when more than one', () => {
    expect(batchText('แพรว ส่งข้อความส่วนตัว: ว่างไหม', 1)).toBe('แพรว ส่งข้อความส่วนตัว: ว่างไหม');
    expect(batchText('แพรว ส่งข้อความส่วนตัว: ว่างไหม', 3)).toBe('แพรว ส่งข้อความส่วนตัว: ว่างไหม\n(ข้อความใหม่ 3 ข้อความ)');
  });
});

describe('push previews', () => {
  const names = (uid: string) => ({ u1: 'ต้น' })[uid];
  it('is one short line with mentions as names', () => {
    expect(previewOf('ช่วยดู\n\n<@u1> กับ <@zz> หน่อย', names)).toBe('ช่วยดู @ต้น กับ @สมาชิก หน่อย');
    const long = previewOf('ก'.repeat(200), names);
    expect([...long]).toHaveLength(80);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('push endpoints', () => {
  const env = {} as Env;
  it('takes only the push services of the major browsers, over https', () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/abc:def',
      'https://jmt17.google.com/fcm/send/abc-_123:def',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAAA',
      'https://web.push.apple.com/QGuQyavXutnMDDS',
      'https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB',
    ])
      expect(pushEndpointOk(ok, env)).toBe(true);
    for (const bad of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://jmt17.google.com/',
      'https://jmt17.google.com/fcm/send/',
      'https://jmt17.google.com/fcm/send/a/b',
      'https://jmt17.google.com/fcm/send/abc?next=elsewhere',
      'https://jmt17.google.com/fcm/send/abc#hash',
      'https://jmt17.google.com.example/fcm/send/abc',
      'https://other.google.com/fcm/send/abc',
      'https://bad.jmt17.google.com/fcm/send/abc',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      'https://evil.example/fcm.googleapis.com',
      'https://fcm.googleapis.com.evil.example/x',
      'https://user:pw@fcm.googleapis.com/x',
      'https://169.254.169.254/latest',
      'https://tangwong.test/api/e2e/push/box',
      'not a url',
    ])
      expect(pushEndpointOk(bad, env)).toBe(false);
  });
  it('lets e2e use the fake push service on the site itself, only with E2E_FAKE_PUSH', () => {
    const fake = 'http://127.0.0.1:8791/api/e2e/push/box1';
    expect(pushEndpointOk(fake, env, 'http://127.0.0.1:8791')).toBe(false);
    const e2e = { E2E_FAKE_PUSH: '1' } as Env;
    expect(pushEndpointOk(fake, e2e, 'http://127.0.0.1:8791')).toBe(true);
    expect(pushEndpointOk(fake, e2e, 'http://127.0.0.1:9999')).toBe(false);
    expect(pushEndpointOk('http://127.0.0.1:8791/api/houses/x', e2e, 'http://127.0.0.1:8791')).toBe(false);
  });
});
