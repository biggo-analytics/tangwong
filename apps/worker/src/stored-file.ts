import { FileNameSchema } from '@tangwong/protocol';
import type { Context } from 'hono';
import * as v from 'valibot';
import { files } from './access';
import { CHUNK } from './file-do';
import { directory, syncFileUsage } from './house-wipe';
import { type App, fail } from './http';

/*
 * One file of a task board (ADR 0041) or of a leave request (ADR 0056), into FileDO and out of it. Who may is asked of
 * the house by the route, on every request.
 */

export interface StoredFile {
  id: string;
  name: string;
  type: string;
  size: number;
}

export function uploadName(c: Context<App>): string {
  const name = v.safeParse(FileNameSchema, c.req.query('name') ?? '');
  if (!name.success || /^\.{1,2}$|\p{Bidi_Control}/u.test(name.output)) throw fail(400, 'bad_name');
  return name.output;
}

/**
 * Store the bytes of an upload the house has made a row for. `false` when that row has gone meanwhile, for example
 * because its board did: nothing else would ever remove the bytes then.
 */
export async function keepBytes(
  c: Context<App>,
  house: string,
  file: StoredFile,
  data: ArrayBuffer,
  row: { kept(): Promise<boolean>; cancel(): Promise<void> },
): Promise<boolean> {
  if (!(await directory(c.env).reserveFileSpace(file.id, house, file.size))) {
    await row.cancel();
    throw fail(409, 'site_full');
  }
  try {
    await files(c, house).taskPut(file.id, data);
    if (await row.kept()) return true;
    await files(c, house).taskRemove([file.id]);
    return false;
  } catch (e) {
    await row.cancel();
    throw e;
  } finally {
    await syncFileUsage(c.env, house, file.id);
  }
}

/** One `bytes=` range within `size`, `null` for none we serve (send it all), `false` for one past the end. */
export function byteRange(header: string | undefined, size: number): { from: number; to: number } | null | false {
  const m = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return from >= size || from > to ? false : { from, to };
}

function stream(c: Context<App>, house: string, id: string, from: number, to: number) {
  const store = files(c, house);
  let n = Math.floor(from / CHUNK);
  return new ReadableStream<Uint8Array>({
    async pull(out) {
      const data = await store.taskChunk(id, n);
      if (!data) return out.error(new Error('Incomplete file'));
      const start = n * CHUNK;
      out.enqueue(new Uint8Array(data).subarray(Math.max(0, from - start), Math.min(data.byteLength, to - start + 1)));
      n++;
      if (n * CHUNK > to) out.close();
    },
  });
}

/** The file for the browser: shown in place when `shown`, else saved. Either way nothing in it can run. */
export function sendStored(c: Context<App>, house: string, file: StoredFile, shown: boolean): Response {
  const tag = `"${file.id}"`;
  const cache = { 'Cache-Control': 'private, no-cache, must-revalidate', ETag: tag, Vary: 'Cookie' };
  if (c.req.header('If-None-Match') === tag) return new Response(null, { status: 304, headers: cache });
  const range = byteRange(c.req.header('Range'), file.size);
  if (range === false)
    return new Response(null, { status: 416, headers: { ...cache, 'Content-Range': `bytes */${file.size}` } });
  const { from, to } = range ?? { from: 0, to: file.size - 1 };
  const filename = encodeURIComponent(file.name).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16)}`);
  const length = to - from + 1;
  const body =
    c.req.method === 'HEAD' ? null : stream(c, house, file.id, from, to).pipeThrough(new FixedLengthStream(length));
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      'Content-Type': shown ? file.type : 'application/octet-stream',
      'Content-Length': String(length),
      'Content-Disposition': `${shown ? 'inline' : 'attachment'}; filename*=UTF-8''${filename}`,
      'Content-Security-Policy':
        "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Accept-Ranges': 'bytes',
      ...(range ? { 'Content-Range': `bytes ${from}-${to}/${file.size}` } : {}),
      ...cache,
    },
  });
}
