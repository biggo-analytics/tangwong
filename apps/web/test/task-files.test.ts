import { MAX_FILE_BYTES, TK_VIDEO_BYTES } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, errorText } from '../src/lib/api';
import { addTaskFile, prepareTaskImage, TASK_IMAGE_SIDE } from '../src/lib/task-files';

const file = (type: string, size = 4, name = 'x.bin') => new File([new Uint8Array(size)], name, { type });
const reply = { id: 'tabc', uid: 'u', name: 'x', type: 'image/png', size: 4, at: 1 };
const fetchOk = () =>
  vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ file: reply }), { status: 201 }));

/** A canvas that writes blobs of the given sizes, and a bitmap of the given shape. */
function fakeCanvas(w: number, h: number, sizes: Record<string, number>) {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage: vi.fn(), fillRect: vi.fn() }),
    toBlob: (done: (b: Blob) => void, type: string) => done(new Blob([new Uint8Array(sizes[type] ?? 1)], { type })),
  };
  vi.stubGlobal('document', { createElement: () => canvas });
  vi.stubGlobal('createImageBitmap', async () => ({ width: w, height: h, close: vi.fn() }));
  return canvas;
}

afterEach(() => vi.unstubAllGlobals());

describe('task attachments on the client', () => {
  it('redraws a photo within the longest side', async () => {
    const canvas = fakeCanvas(5120, 2560, { 'image/jpeg': 100 });
    const out = await prepareTaskImage(file('image/jpeg'));
    expect([canvas.width, canvas.height, out.size]).toEqual([TASK_IMAGE_SIDE, 1280, 100]);
  });

  it('keeps a PNG a PNG unless that is too big, then makes a JPEG of it', async () => {
    fakeCanvas(10, 10, { 'image/png': 50, 'image/jpeg': 20 });
    expect((await prepareTaskImage(file('image/png'))).type).toBe('image/png');
    fakeCanvas(10, 10, { 'image/png': MAX_FILE_BYTES + 1, 'image/jpeg': 20 });
    expect((await prepareTaskImage(file('image/png'))).type).toBe('image/jpeg');
    const sent = fetchOk();
    vi.stubGlobal('fetch', sent);
    await addTaskFile('h', 3, file('image/png', 4, 'shot.png'));
    expect(sent.mock.calls[0]![0]).toBe('/api/houses/h/task-files?board=3&name=shot.jpg&type=image%2Fjpeg');
  });

  it('leaves other files, and pictures the browser cannot read, as they are', async () => {
    const gif = file('image/gif');
    expect(await prepareTaskImage(gif)).toBe(gif);
    vi.stubGlobal('createImageBitmap', async () => Promise.reject(new Error('no')));
    const broken = file('image/jpeg');
    expect(await prepareTaskImage(broken)).toBe(broken);
  });

  it('refuses what is over the limit before sending, and words it', async () => {
    const sent = fetchOk();
    vi.stubGlobal('fetch', sent);
    const doc = await addTaskFile('h', 1, file('application/pdf', MAX_FILE_BYTES + 1)).catch(errorText);
    const video = await addTaskFile('h', 1, file('video/mp4', TK_VIDEO_BYTES + 1)).catch(errorText);
    expect([doc, video]).toEqual(['ไฟล์ใหญ่เกิน 10 MB', 'วิดีโอใหญ่เกิน 25 MB']);
    expect(sent).not.toHaveBeenCalled();
  });

  it('gives addresses for a file and for the download', () => {
    expect(api.taskFileUrl('h', 'tabc')).toBe('/api/houses/h/task-files/tabc');
    expect(api.taskFileUrl('h', 'tabc', true)).toBe('/api/houses/h/task-files/tabc?dl=1');
  });
});
