import { env, runDurableObjectAlarm, runInDurableObject, SELF } from 'cloudflare:test';
import { SITE_FILE_WARN } from '@tangwong/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { sign } from '../src/auth';
import {
  MUSIC_AUTO_UNITS_PER_DAY,
  MUSIC_PLAYLIST_UNITS,
  MUSIC_PLAYLIST_UNITS_PER_DAY,
  MUSIC_SEARCH_UNITS,
  MUSIC_SEARCHES_PER_IP,
} from '../src/directory-do';
import { network } from '../src/http';
import app from '../src/index';
import { SHARES } from '../src/shares';
import { api, json, newHouse, ORIGIN, sameDay, signup } from './helpers';

const dir = () => env.DIRECTORY.get(env.DIRECTORY.idFromName('directory'));
const hash = async (text: string) => (await sign(env.SESSION_SECRET, text)).slice(0, 16);
const person = (uid: string) => hash(`share:${uid}`);
const net = (address: string) => hash(`network:${network(address)}`);
const rows = () =>
  runInDurableObject(dir(), (_o, state) =>
    state.storage.sql
      .exec<{ day: string; k: string; n: number }>('SELECT day, k, n FROM day_shares ORDER BY k')
      .toArray(),
  );

beforeEach(() => sameDay(), 15_000);
afterEach(() => runInDurableObject(dir(), (_o, state) => void state.storage.sql.exec('DELETE FROM day_shares')));

describe('the network an address counts as', () => {
  it.each([
    ['203.0.113.9', '203.0.113.9'],
    ['::ffff:203.0.113.9', '203.0.113.9'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:0DB8:0001:0002:ffff::1', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['2001:db8:1::', '2001:db8:1:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['anon', 'anon'],
  ])('%s is %s', (address, expected) => {
    expect(network(address)).toBe(expected);
  });
});

describe("the day's shares", () => {
  it('counts a person and a network apart, never past either, and starts again the next day', async () => {
    const day1 = Date.UTC(2030, 0, 1, 12);
    const day2 = day1 + 86_400_000;
    const { person: mine, network: all } = SHARES.houses;
    expect(await dir().takeShare('houses', { person: 'p1', network: 'n1' }, mine, day1)).toBe(true);
    expect(await dir().takeShare('houses', { person: 'p1', network: 'n1' }, 1, day1)).toBe(false);
    // the same person elsewhere is still the same person, and a refusal counts nowhere
    expect(await dir().takeShare('houses', { person: 'p1', network: 'n2' }, 1, day1)).toBe(false);
    // other accounts behind the network have what is left of it, and no more
    expect(await dir().takeShare('houses', { person: 'p2', network: 'n1' }, 1, day1)).toBe(true);
    for (let i = 0; i < Math.floor((all - mine - 1) / mine); i++)
      expect(await dir().takeShare('houses', { person: `more${i}`, network: 'n1' }, mine, day1)).toBe(true);
    expect(await dir().takeShare('houses', { person: 'last', network: 'n1' }, mine, day1)).toBe(false);
    expect(await dir().takeShare('houses', { person: 'last', network: 'n3' }, mine, day1)).toBe(true);
    // what one thing uses does not touch another
    expect(await dir().takeShare('upload', { person: 'p1', network: 'n1' }, 1000, day1)).toBe(true);
    expect(await dir().takeShare('houses', { person: 'p1', network: 'n1' }, 1, day2)).toBe(true);
    expect(new Set((await rows()).map((r) => r.day))).toEqual(new Set(['2030-01-02']));
  });

  it('forgets a finished day by itself, on a quiet site too', async () => {
    await dir().takeShare('apps', { network: 'quiet' });
    expect(await rows()).toHaveLength(1);
    await runInDurableObject(dir(), async (_o, state) => {
      expect(await state.storage.getAlarm()).toBeLessThanOrEqual(Date.now() + 86_400_000);
      state.storage.sql.exec("UPDATE day_shares SET day = '2020-01-01'");
    });
    expect(await runDurableObjectAlarm(dir())).toBe(true);
    expect(await rows()).toEqual([]);
  });

  it('limits the houses a person makes in a day, and the houses made by all accounts of one network', async () => {
    const [a, b, c] = await Promise.all(['ก', 'ข', 'ค'].map((n) => signup(n)));
    const make = (cookie: string, address: string) =>
      api('/api/houses', { cookie, body: { name: 'บ้านใหม่' }, headers: { 'CF-Connecting-IP': address } });
    await dir().takeShare('houses', { person: await person(a!.uid) }, SHARES.houses.person - 1);
    expect((await make(a!.cookie, '2001:db8:7:7::1')).status).toBe(201);
    const refused = await make(a!.cookie, '2001:db8:7:7::1');
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: 'daily_limit' });
    // another account is another person, but every address of the /64 is the same network
    await dir().takeShare('houses', { network: await net('2001:db8:7:7::') }, SHARES.houses.network - 2);
    expect((await make(b!.cookie, '2001:db8:7:7:aaaa::2')).status).toBe(201);
    expect((await make(c!.cookie, '2001:db8:7:7:bbbb::3')).status).toBe(429);
    expect((await make(c!.cookie, '2001:db8:7:8::1')).status).toBe(201);
    // neither an account nor an address can be read from what is kept
    const kept = JSON.stringify(await rows());
    for (const secret of [a!.uid, b!.uid, '2001:db8']) expect(kept).not.toContain(secret);
  });

  it('counts the bytes a person sends as chat files and as attachments in one share', async () => {
    const a = await signup('คนส่ง');
    const house = await newHouse(a.cookie);
    const send = (path: string) =>
      SELF.fetch(`${ORIGIN}/api/houses/${house.id}/${path}`, {
        method: 'POST',
        headers: { Cookie: a.cookie, Origin: ORIGIN, 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(100),
      });
    await dir().takeShare('upload', { person: await person(a.uid) }, SHARES.upload.person - 100);
    expect((await send('files?name=a.bin')).status).toBe(201);
    for (const path of ['files?name=b.bin', 'task-files?name=b.bin&board=1']) {
      const refused = await send(path);
      expect(refused.status).toBe(429);
      expect(await refused.json()).toEqual({ error: 'daily_limit' });
    }
    const { files } = await json<{ files: unknown[] }>(api(`/api/houses/${house.id}/files`, { cookie: a.cookie }));
    expect(files).toHaveLength(1);
  });

  it('keeps one network from filling the report box or the list of connected apps', async () => {
    const a = await signup('ผู้แจ้ง');
    const from = (address: string) => ({ 'CF-Connecting-IP': address });
    const report = (address: string) =>
      api('/api/reports', { cookie: a.cookie, body: { category: 'bug', message: 'ทดสอบ' }, headers: from(address) });
    await dir().takeShare('reports', { network: await net('198.51.100.7') }, SHARES.reports.network);
    const full = await report('198.51.100.7');
    expect(full.status).toBe(429);
    expect(await full.json()).toEqual({ error: 'report_limit' });
    expect((await report('198.51.100.8')).status).toBe(201);
    const register = (address: string) =>
      api('/oauth/register', { body: { redirect_uris: ['http://127.0.0.1:7777/cb'] }, headers: from(address) });
    await dir().takeShare('apps', { network: await net('198.51.100.7') }, SHARES.apps.network);
    expect((await register('198.51.100.7')).status).toBe(429);
    expect((await register('198.51.100.8')).status).toBe(201);
  });

  it('counts music searches and playlists for a whole /64', async () => {
    const a = await signup('นักฟัง');
    const house = await newHouse(a.cookie);
    const key = await net('2001:db8:9:9::');
    for (let i = 0; i < MUSIC_SEARCHES_PER_IP; i++) expect(await dir().musicSearch(`m${i}`, key)).toBe(true);
    await dir().takeShare('playlists', { network: key }, SHARES.playlists.network);
    const ask = async (path: string, address: string) =>
      (
        await app.request(
          `${ORIGIN}/api/houses/${house.id}/music/${path}`,
          { headers: { Cookie: a.cookie, 'CF-Connecting-IP': address } },
          { ...env, E2E_FAKE_YOUTUBE: '1' },
        )
      ).status;
    for (const path of ['search?q=song', 'playlist?list=PL_someplaylist_1234']) {
      expect(await ask(path, '2001:db8:9:9:1:2:3:4')).toBe(429);
      expect(await ask(path, '2001:db8:9:a::1')).toBe(200);
    }
  });

  it('leaves music searches for people, however many accounts and houses ask for playlists and similar songs', async () => {
    const day = Date.UTC(2031, 0, 1);
    const playlists = Math.floor(MUSIC_PLAYLIST_UNITS_PER_DAY / MUSIC_PLAYLIST_UNITS);
    for (let i = 0; i < playlists; i++) expect(await dir().musicPlaylist(`g${i}`, day)).toBe(true);
    expect(await dir().musicPlaylist('one more', day)).toBe(false);
    const similar = Math.floor(MUSIC_AUTO_UNITS_PER_DAY / MUSIC_SEARCH_UNITS);
    for (let i = 0; i < similar; i++) expect(await dir().musicAutoSearch(`h${i}`, `g${i}`, day)).toBe(true);
    expect(await dir().musicAutoSearch('one', 'more', day)).toBe(false);
    expect(await dir().musicSearch('somebody', 'elsewhere', day)).toBe(true);
  });

  it('counts only the person on a local server, where everybody has the same address', async () => {
    const a = await signup('คนในเครื่อง');
    for (const address of ['127.0.0.1', '::1'])
      expect(
        (
          await api('/api/houses', {
            cookie: a.cookie,
            body: { name: 'บ้าน' },
            headers: { 'CF-Connecting-IP': address },
          })
        ).status,
      ).toBe(201);
    expect(await rows()).toEqual([{ day: expect.any(String), k: `houses:person:${await person(a.uid)}`, n: 2 }]);
  });

  it('stops copies of files at the first warning, which leaves the last room for what people send', async () => {
    const { used, held } = await dir().fileSpace();
    await dir().setFileUsage('copyhouse', SITE_FILE_WARN[0] - used - held - 10);
    expect(await dir().reserveFileSpace('copy1', 'copyhouse', 10, true)).toBe(true);
    expect(await dir().reserveFileSpace('copy2', 'copyhouse', 1, true)).toBe(false);
    expect(await dir().reserveFileSpace('sent1', 'copyhouse', 1)).toBe(true);
    await dir().setFileUsage('copyhouse', 0, 'copy1');
    await dir().setFileUsage('copyhouse', 0, 'sent1');
  });
});
