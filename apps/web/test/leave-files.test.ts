import { LV_FILE_BYTES } from '@tangwong/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../src/lib/api';
import { addLeaveFile, leaveFileUrl } from '../src/lib/leave-files';

const file = (type: string, size = 4, name = 'ใบรับรองแพทย์.pdf') => new File([new Uint8Array(size)], name, { type });
const kept = { id: 'v123', name: 'ใบรับรองแพทย์.pdf', type: 'application/pdf', size: 4, at: 1 };
const answer = (body: unknown, status = 201) =>
  vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe('documents of a leave request on the client', () => {
  it('uploads one under its own name and gives what the house keeps', async () => {
    const sent = answer({ file: kept });
    vi.stubGlobal('fetch', sent);
    expect(await addLeaveFile('บ้าน/1', file('application/pdf'))).toEqual(kept);
    const [url, init] = sent.mock.calls[0]!;
    expect(url).toBe(
      `/api/houses/${encodeURIComponent('บ้าน/1')}/leave-files?${new URLSearchParams({ name: kept.name, type: kept.type })}`,
    );
    expect(init?.method).toBe('POST');
    expect(init?.body).toMatchObject({ size: 4 });
  });

  it('refuses another kind of file, and one that is too large, before anything is sent', async () => {
    const sent = answer({ file: kept });
    vi.stubGlobal('fetch', sent);
    const code = (f: File) => addLeaveFile('h', f).catch((e: ApiError) => e.code);
    expect(await code(file('text/html'))).toBe('lv_filetype');
    expect(await code(file('image/gif'))).toBe('lv_filetype');
    expect(await code(file('application/pdf', LV_FILE_BYTES + 1))).toBe('file_too_large');
    expect(sent).not.toHaveBeenCalled();
  });

  it('takes no answer without a document for a success', async () => {
    vi.stubGlobal('fetch', answer({ ok: true }));
    await expect(addLeaveFile('h', file('application/pdf'))).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('opens a document in the page or saves it', () => {
    expect(leaveFileUrl('h', 'v1')).toBe('/api/houses/h/leave-files/v1');
    expect(leaveFileUrl('h', 'v1', true)).toBe('/api/houses/h/leave-files/v1?dl=1');
  });
});
