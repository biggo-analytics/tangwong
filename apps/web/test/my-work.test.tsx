import { applyWork } from '@tangwong/meeting';
import { initialExtras, type TeamOverview, type TeamView, type WorkInbox } from '@tangwong/protocol/team';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HouseSession } from '../src/lib/house';
import { watchWork } from '../src/lib/work-read';
import { MyWork } from '../src/ui/team/MyWork';
import { ProjectLinks } from '../src/ui/team/ProjectLinks';
import { roomDocument } from '../src/ui/team/room-document';
import type { World } from '../src/world/engine';
import { lampOf, projectLamps } from '../src/world/project-lamps';

vi.mock('../src/lib/browser-wasm', () => ({ worldWasm: () => undefined, documentPath: () => undefined }));

const now = Date.UTC(2026, 11, 21, 2);
const uid = 'owner';
const zone = 'meet';
const today = '2026-12-21';
const host = document.createElement('div');
const request = vi.fn<(url: string, options: RequestInit) => Promise<Response>>();
let house: HouseSession;
const tick = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(250);
  });
const click = (label: string) =>
  act(() => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!.click());
const response = (data: unknown) => new Response(JSON.stringify(data));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  document.body.append(host);
  house = new HouseSession('abcdefgh12', uid, 'v1');
  house.status.value = 'open';
  vi.stubGlobal('fetch', request.mockReset());
});
afterEach(() => {
  act(() => render(null, host));
  host.remove();
  house.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('sorts live cross-source assignments by day, filters, opens their sources and clears on revocation', async () => {
  const data: WorkInbox = {
    projects: [{ zone, name: 'Workspace', id: 'one', title: 'Pitch', due: today, status: 'blocked' }],
    cards: [{ board: 3, card: 5, item: 4, name: 'Review', title: 'Proofread', due: '2026-12-20' }],
    truncated: false,
  };
  const by = { uid, name: 'ทีม' };
  const work = applyWork(
    null,
    { kind: 'create', id: '1', title: 'Daily', due: '', zone, blocker: '', incident: false },
    { by, now },
  );
  if (!work.ok || !work.item) throw new Error('invalid test data');
  const meetings = [
    { zone, name: 'Meeting', item: { ...by, id: 6, text: 'Slides', who: by.name, at: now, done: false } },
  ];
  request.mockResolvedValueOnce(response(data)).mockResolvedValueOnce(response({ ...data, cards: [], projects: [] }));
  const openCard = vi.fn(),
    openDaily = vi.fn(),
    openTab = vi.fn();
  const daily = [work.item];
  act(() => render(<MyWork {...{ house, daily, today, meetings, openCard, openDaily, openTab }} />, host));
  await tick();
  expect(request).toHaveBeenCalledWith(
    '/api/houses/abcdefgh12/my-work',
    expect.objectContaining({ cache: 'no-store', mode: 'same-origin', redirect: 'error' }),
  );
  const rows = () => [...host.querySelectorAll('.wi-row b')].map((b) => b.textContent);
  expect(rows()).toEqual(['Proofread', 'Pitch', 'Daily', 'Slides']);
  click('Proofread');
  expect(openCard).toHaveBeenCalledWith(3, 5);
  click('Pitch');
  expect(openTab).toHaveBeenCalledWith('team:meet:one');
  click('Daily');
  expect(openDaily).toHaveBeenCalledWith('1');
  click('เกินกำหนด');
  expect(rows()).toEqual(['Proofread']);
  click('วันนี้');
  expect(rows()).toEqual(['Pitch']);
  click('ติดปัญหา');
  expect(rows()).toEqual(['Pitch']);
  click('ทุกงาน');
  act(() => {
    house.teamChanges.value = { zone };
    house.tasks.boards.value = [];
  });
  expect(rows()).toEqual(['Daily', 'Slides']);
  await tick();
  expect(request).toHaveBeenCalledTimes(2);
  expect(rows()).toEqual(['Daily', 'Slides']);
  act(() => {
    const input = host.querySelector('input')!;
    input.value = 'SLI';
    input.dispatchEvent(new Event('input'));
  });
  expect(rows()).toEqual(['Slides']);
});

it('refreshes quiet card edits only while visible and never restores superseded private data', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const snapshots = vi.fn();
  const first = { projects: [], cards: [{ title: 'Assigned' }] };
  const latest = { projects: [], cards: [{ title: 'New name' }] };
  let complete!: (r: Response) => void;
  request
    .mockResolvedValueOnce(response(first))
    .mockResolvedValueOnce(response(latest))
    .mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          complete = resolve;
        }),
    )
    .mockResolvedValueOnce(new Response('{}', { status: 409 }));
  const stop = watchWork(house, 'my-work', snapshots);
  await tick();
  expect(request.mock.calls[0]![1].headers).toMatchObject({ 'X-TW-Viewer': uid });
  expect(snapshots).toHaveBeenLastCalledWith(first);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(snapshots).toHaveBeenLastCalledWith(latest);
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(snapshots).toHaveBeenLastCalledWith();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(request).toHaveBeenCalledTimes(2);
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await tick();
  house.teamChanges.value = { zone };
  await tick();
  expect(snapshots).toHaveBeenLastCalledWith(undefined, true);
  complete(response(first));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(snapshots).toHaveBeenLastCalledWith(undefined, true);
  expect(request).toHaveBeenCalledTimes(4);
  stop();
});

it('recomputes late indicators at Bangkok midnight without a new room event', async () => {
  vi.setSystemTime(Date.UTC(2026, 11, 21, 16, 59, 59));
  const row = { zone, name: 'Room', open: 1, blocked: 0, late: 0, mine: 1, completed: 0 };
  request.mockResolvedValueOnce(response([row])).mockResolvedValueOnce(response([{ ...row, late: 1 }]));
  const world: Pick<World, 'drawProject' | 'projectLights' | 'resumeMap'> = { resumeMap: vi.fn() };
  const stop = projectLamps(house, world);
  await tick();
  expect(world.projectLights?.get(zone)?.text).toBe('งาน 1');
  await vi.advanceTimersByTimeAsync(900);
  expect(world.projectLights?.get(zone)?.text).toBe('เลยกำหนด 1');
  stop();
  await vi.advanceTimersByTimeAsync(86_400_000);
  expect(request).toHaveBeenCalledTimes(2);
});

it('renders project signals for accessible rooms, drops them before reloading and ignores late responses', async () => {
  const row: TeamOverview = { zone, name: 'Project', open: 3, blocked: 1, mine: 2, late: 1, completed: 2 };
  expect(lampOf(row).text).toBe('ติด 1');
  expect(lampOf({ ...row, blocked: 0 }).text).toContain('เลยกำหนด');
  expect(lampOf({ ...row, blocked: 0, late: 0 }).text).toBe('งาน 3');
  expect(lampOf({ ...row, blocked: 0, late: 0, open: 0 }).text).toBe('ครบแล้ว');
  const world: Pick<World, 'drawProject' | 'projectLights' | 'resumeMap'> = { resumeMap: vi.fn() };
  const g = {
    measureText: () => ({ width: 22 }),
    beginPath: vi.fn(),
    roundRect: vi.fn(),
    fill: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
  let complete!: (r: Response) => void;
  request.mockResolvedValueOnce(response([row])).mockImplementationOnce(
    () =>
      new Promise<Response>((done) => {
        complete = done;
      }),
  );
  const stop = projectLamps(house, world);
  await tick();
  expect(world.projectLights?.get(zone)).toEqual(lampOf(row));
  expect(world.projectLights?.has('secret')).toBe(false);
  expect(request).toHaveBeenCalledTimes(1);
  expect(world.drawProject?.(g, 'secret', 10, 10, 1)).toBe(0);
  expect(world.drawProject?.(g, zone, 10, 10, 1)).toBe(50);
  expect(g.fillText).toHaveBeenCalledWith('ติด 1', 30, 20.5);
  house.teamChanges.value = { zone };
  expect(world.drawProject).toBeUndefined();
  expect(world.projectLights).toBeUndefined();
  await tick();
  house.status.value = 'closed';
  complete(response([row]));
  await tick();
  expect(world.drawProject).toBeUndefined();
  expect(world.projectLights).toBeUndefined();
  stop();
  house.status.value = 'open';
  await tick();
  expect(request).toHaveBeenCalledTimes(2);
});

it('constructs canonical, token-free Google and Miro previews only', () => {
  expect(roomDocument('https://docs.google.com/spreadsheets/d/abcdefghijkl/edit?usp=sharing#gid=73')?.src).toBe(
    'https://docs.google.com/spreadsheets/d/abcdefghijkl/preview?gid=73',
  );
  expect(roomDocument('https://docs.google.com/presentation/u/1/d/abcdefghijkl/edit#slide=id.123')?.src).toBe(
    'https://docs.google.com/presentation/d/abcdefghijkl/embed',
  );
  expect(roomDocument('https://miro.com/app/board/abcdef123456=/?token=private')?.src).toBe(
    'https://miro.com/app/live-embed/abcdef123456=/',
  );
  for (const value of [
    'bad URL',
    'javascript:alert(1)',
    'https://a:password@docs.google.com/document/d/abcdefghijk/edit',
    'https://miro.com.evil.test/app/board/abcdefghijkl/',
    'http://miro.com/app/board/abcdefghijkl/',
    'https://docs.google.com:8443/document/d/abcdefghijkl/edit',
    'https://docs.google.com/document/d/abcdefghijk/edit/more',
    'https://docs.google.com/forms/d/abcdefghijk/edit',
    'https://miro.com/app/board/not%2Fallowed/',
  ])
    expect(roomDocument(value)).toBeNull();
});

it('loads documents only after explicit action and removes the frame when its link disappears', () => {
  // Keep the preview detached: this test checks its markup without an external navigation.
  host.remove();
  const view: TeamView = {
    zone,
    name: 'Team',
    admin: false,
    owner: false,
    revision: 1,
    enabled: ['room'],
    people: [],
    providers: [],
    writable: [],
    data: {},
    stale: [],
    extras: initialExtras(),
    audit: [],
    tasks: [],
    links: [
      { id: '1', title: 'Plan', url: 'https://docs.google.com/document/d/abcdefghijkl/edit?sharing=secret' },
      { id: '2', title: 'Other', url: 'https://example.org/' },
    ],
  };
  const show = () =>
    act(() =>
      render(<ProjectLinks {...{ house, zone, view, uid, today, members: [], open: vi.fn(), send: vi.fn() }} />, host),
    );
  show();
  expect(host.querySelector('iframe')).toBeNull();
  expect(request).not.toHaveBeenCalled();
  click('เปิดในห้อง');
  const frame = host.querySelector('iframe')!;
  expect(frame.title).toBe('Plan');
  expect(frame.src).toBe('https://docs.google.com/document/d/abcdefghijkl/preview');
  expect(frame.getAttribute('sandbox')).toBe('allow-scripts allow-same-origin');
  expect(frame.getAttribute('referrerpolicy')).toBe('no-referrer');
  const link = view.links[0]!;
  view.links = [{ ...link, url: 'https://miro.com/app/board/abcdef123456/' }];
  show();
  expect(host.querySelector('iframe')).toBeNull();
  view.links = [link];
  show();
  expect(host.querySelector('iframe')).toBeNull();
  click('เปิดในห้อง');
  expect(host.querySelector('iframe')).not.toBeNull();
  act(() => {
    house.status.value = 'retrying';
  });
  expect(host.querySelector('iframe')).toBeNull();
  expect(host.querySelector<HTMLButtonElement>('button[aria-expanded]')?.disabled).toBe(true);
  act(() => {
    house.status.value = 'open';
  });
  expect(host.querySelector('iframe')).toBeNull();
  click('เปิดในห้อง');
  expect(host.querySelector('iframe')).not.toBeNull();
  view.links = [];
  show();
  expect(host.querySelector('iframe')).toBeNull();
});
