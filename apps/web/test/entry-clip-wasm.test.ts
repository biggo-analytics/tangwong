import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_FILE_BYTES } from '@tangwong/protocol';
import { afterEach, expect, it, vi } from 'vitest';
import * as loader from '../src/lib/browser-wasm';
import { entryPlan, goals } from '../src/lib/entry-plan';
import { clipRemaining } from '../src/ui/RecordClip';
import { roomDocument } from '../src/ui/team/room-document';

const instance = loader.instantiateWorld(
  new WebAssembly.Module(readFileSync(join(__dirname, '../src/lib/generated/world.wasm'))),
);
afterEach(() => vi.restoreAllMocks());

it('keeps the world module lazy for ordinary visits and existing invite and chat routes', () => {
  const runtime = vi.spyOn(loader, 'worldWasm').mockReturnValue(undefined);
  for (const query of ['', 'invite=house', 'm=c1-2', 'task=12.8'])
    expect(entryPlan('explore', new URLSearchParams(query))).toBe('explore');
  expect(runtime).not.toHaveBeenCalled();
  expect(entryPlan('explore', new URLSearchParams('table=xo-1'))).toBe('tableLink');
  expect(runtime).toHaveBeenCalledOnce();
});

it('picks the same destination before and after the browser module is ready', () => {
  const runtime = vi.spyOn(loader, 'worldWasm');
  for (const raw of ['', 'm=c1-2', 'event=1', 'table=xo-1', 'meet=rm2', 'meet=meet&table=xo-1', 'event=9&event=1']) {
    for (const goal of goals) {
      const params = new URLSearchParams(raw);
      runtime.mockReturnValue(undefined);
      const fallback = entryPlan(goal, params);
      runtime.mockReturnValue(instance);
      expect(entryPlan(goal, params)).toBe(fallback);
    }
  }
  expect(entryPlan('chat', new URLSearchParams('event=2'))).toBe('event');
  expect(entryPlan('meet', new URLSearchParams('event=1&table=xo-1'))).toBe('invalid');
});
it('projects remaining duration and cuts off near the maximum file size even offline', () => {
  const runtime = vi.spyOn(loader, 'worldWasm');
  for (const elapsed of [0, 500, 1000, 10100, 59999, 60000, 65000]) {
    for (const used of [0, 18000, 4755333, 9000000, MAX_FILE_BYTES - 1, MAX_FILE_BYTES]) {
      for (const part of [0, 70000, 2000000]) {
        runtime.mockReturnValue(undefined);
        const seconds = clipRemaining(used, part, elapsed);
        runtime.mockReturnValue(instance);
        expect(clipRemaining(used, part, elapsed)).toBe(seconds);
      }
    }
  }
  expect(clipRemaining(MAX_FILE_BYTES - 1, 1, 500)).toBe(0);
  expect(clipRemaining(1000, 1000, 1000)).toBe(59);
});
it('extracts only viewer IDs with the same result offline and clears the temporary path', () => {
  const runtime = vi.spyOn(loader, 'worldWasm');
  const paths = [
    '/document/d/0123456789/',
    '/presentation/u/2/d/abcdefghij/edit',
    '/spreadsheets/d/abcd-efghi/view',
    '/app/board/ab9-12=/',
    '/app/live-embed/123456==',
    '/app/board/too',
    '/app/board/12%2F3456',
    '/document/d/0123456789/edit//',
    '/document/u//d/abcdefghij',
    '/app/board/xyz123===',
    '/document/d/abcd=efghi',
  ];
  for (const origin of ['https://miro.com', 'https://docs.google.com', 'https://docs.google.com.example.org']) {
    for (const path of paths) {
      const url = `${origin}${path}?token=secret#gid=12`;
      runtime.mockReturnValue(undefined);
      const fallback = roomDocument(url);
      runtime.mockReturnValue(instance);
      expect(roomDocument(url)).toEqual(fallback);
      expect(
        instance
          .bytes()
          .slice(0, path.length)
          .every((v) => !v),
      ).toBe(true);
    }
  }
});
