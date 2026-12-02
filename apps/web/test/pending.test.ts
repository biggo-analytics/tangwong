import { MAX_FILE_BYTES } from '@tangwong/protocol';
import { describe, expect, it, vi } from 'vitest';
import { MAX_PENDING, stageFiles, uploadStaged } from '../src/lib/pending';

const file = (name: string, size = 2) => new File([new Uint8Array(size)], name, { type: 'image/png' });

describe('files waiting in the chat composer', () => {
  it('adds files, skips empty ones and notes oversize ones', () => {
    const big = file('big.png', 4);
    const r = stageFiles([file('a.png')], [file('b.png'), file('empty.png', 0), big], 3);
    expect(r.files.map((f) => f.name)).toEqual(['a.png', 'b.png']);
    expect(r.notes).toHaveLength(1);
    expect(r.notes[0]).toContain('big.png');
    expect(MAX_FILE_BYTES).toBeGreaterThan(0);
  });

  it('keeps at most five at once and says so once', () => {
    const r = stageFiles(
      [],
      Array.from({ length: 8 }, (_, i) => file(`f${i}.png`)),
    );
    expect(r.files).toHaveLength(MAX_PENDING);
    expect(r.notes).toHaveLength(1);
    expect(stageFiles(r.files, null).files).toHaveLength(MAX_PENDING);
  });

  it('uploads in order and keeps only the failures waiting', async () => {
    const seen: string[] = [];
    const up = vi.fn(async (f: File) => {
      seen.push(f.name);
      if (f.name === 'bad.png') throw new Error('x');
    });
    const failed = await uploadStaged([file('a.png'), file('bad.png'), file('c.png')], up);
    expect(seen).toEqual(['a.png', 'bad.png', 'c.png']);
    expect(failed.map((f) => f.name)).toEqual(['bad.png']);
  });
});
