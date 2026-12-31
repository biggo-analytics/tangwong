import { HOUSE_FILE_QUOTA_LABEL, MAX_FILE_BYTES, type SharedFile } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { uploadStaged } from '../lib/pending';
import { me, toast } from '../lib/store';
import { bytes, clock, day } from '../lib/util';
import { IMAGE_TYPES, isPlainClick, openViewer, type ViewImage } from '../lib/viewer';
import { ConfirmButton, Icon } from './common';

// a window over the page: while it loads, nothing may move in the list behind it
const ClipPlayer = lazyOf(() => import('./RecordClip').then((m) => m.ClipPlayer), null);
const KINDS: [RegExp, string, string][] = [
  [/^image\//, 'IMG', '#2F9D57'],
  [/pdf$/, 'PDF', '#E5484D'],
  [/^audio\//, 'AUD', '#7A55C0'],
  [/^video\//, 'VID', '#F08A3C'],
  [/zip|compressed|tar|rar|7z/, 'ZIP', '#8A6A3B'],
  [/sheet|excel|csv/, 'XLS', '#2F9D57'],
  [/word|document|text\//, 'DOC', '#2D4BA0'],
];
const kind = (type: string) => KINDS.find(([re]) => re.test(type)) ?? [null, 'FILE', '#8a90a0'];

/**
 * A shared file in chat or in the file list: image preview or a download chip.
 * A plain click on a picture opens the viewer over `gallery` (the pictures of the same list); a click with a modifier key
 * still follows the link into a new tab.
 */
export function FileCard({
  house,
  file,
  row = false,
  gallery,
}: {
  house: string;
  file: SharedFile;
  row?: boolean;
  gallery?: ViewImage[];
}) {
  const img = IMAGE_TYPES.has(file.type);
  const [play, setPlay] = useState(false);
  const [, label, color] = kind(file.type);
  return (
    <>
      <a
        class={`fmsg${img ? ' img' : ''}${row ? ' row' : ''}`}
        href={api.fileUrl(house, file.id, !img)}
        target={img ? '_blank' : undefined}
        rel="noopener"
        download={img ? undefined : file.name}
        onClick={
          img
            ? (e) => {
                if (!isPlainClick(e)) return;
                e.preventDefault();
                openViewer(gallery ?? [], file.id, { house, file, who: file.by, at: file.at }, e.currentTarget);
              }
            : undefined
        }
      >
        {img ? (
          <img src={api.fileUrl(house, file.id)} alt={file.name} loading="lazy" decoding="async" />
        ) : (
          <span class="ficon" style={{ '--fc': color }} aria-hidden="true">
            {label}
          </span>
        )}
        <span class="fmeta">
          <b>{file.name}</b>
          <span>{bytes(file.size)}</span>
        </span>
      </a>
      {(file.type === 'audio/wav' || /^(video|audio)\/(mp4|webm)$/.test(file.type)) && (
        <button type="button" class="btn sm" onClick={() => setPlay(true)}>
          เล่นคลิป
        </button>
      )}
      {play && (
        <ClipPlayer key={file.id} url={api.fileUrl(house, file.id, true)} file={file} close={() => setPlay(false)} />
      )}
    </>
  );
}

/** Upload helper shared by the chat (button, paste, drop) and the file list. */
export async function shareFiles(house: HouseSession, list: FileList | File[] | null | undefined) {
  const files = Array.from(list ?? []).slice(0, 5);
  for (const f of files) {
    if (['closed', 'kicked', 'deleted'].includes(house.status.peek())) break;
    if (f.size > MAX_FILE_BYTES) {
      toast(`${f.name} ใหญ่เกิน ${bytes(MAX_FILE_BYTES)}`);
      continue;
    }
    if (f.size === 0) continue;
    toast(`กำลังส่ง ${f.name}…`, 1600);
    try {
      await api.upload(house.id, f);
    } catch (e) {
      toast(errorText(e));
    }
  }
}

/** Upload the files waiting in the chat composer; returns the ones that failed (they stay waiting). */
export function sendStaged(
  house: HouseSession,
  files: File[],
  current: () => boolean,
  where: { ch?: number; dm?: string; parent?: number } = {},
): Promise<File[]> {
  return uploadStaged(files, async (f) => {
    if (!current()) return;
    toast(`กำลังส่ง ${f.name}…`, 1600);
    try {
      return await api.upload(house.id, f, where);
    } catch (e) {
      if (current()) toast(errorText(e));
      throw e;
    }
  });
}

export function FilesPane({ house }: { house: HouseSession }) {
  const self = me.value!;
  const staff = house.can('board');
  const [data, setData] = useState<{ files: SharedFile[]; used: number; quota?: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const chatFiles = house.chat.value.filter((m) => m.file).length;
  const load = () =>
    api
      .files(house.id)
      .then(setData)
      .catch((e) => toast(errorText(e)));
  useEffect(() => {
    void load();
  }, [chatFiles]);

  const pick = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    setBusy(true);
    await shareFiles(house, input.files);
    input.value = '';
    setBusy(false);
    void load();
  };
  const del = async (f: SharedFile) => {
    try {
      await api.deleteFile(house.id, f.id);
      void load();
    } catch (e) {
      toast(errorText(e));
    }
  };

  return (
    <section class="bpane files">
      <label class={`dropbox${busy ? ' busy' : ''}`}>
        <Icon name="clip" />
        <b>{busy ? 'กำลังส่ง…' : 'เลือกไฟล์เพื่อแชร์ให้ทั้งบ้าน'}</b>
        <span class="muted">ไฟล์ละไม่เกิน {bytes(MAX_FILE_BYTES)} · ลากไฟล์มาวางในแชทได้</span>
        <input type="file" multiple class="sr-only" onChange={pick} disabled={busy} />
      </label>
      {data && (
        <p class="muted fquota">
          ใช้ไป {data.quota ? `${(data.used / 1_000_000).toFixed(1)} MB` : bytes(data.used)} จาก{' '}
          {data.quota ? `${data.quota / 1_000_000} MB` : HOUSE_FILE_QUOTA_LABEL} · ถ้าพื้นที่เต็ม ให้ลบไฟล์เก่าก่อนส่งไฟล์ใหม่
        </p>
      )}
      <ul class="flist">
        {data?.files.length === 0 && <li class="muted">ยังไม่มีไฟล์ในบ้าน</li>}
        {data?.files.map((f) => (
          <li key={f.id}>
            <FileCard house={house.id} file={f} row />
            <span class="fby">
              {f.uid === self.uid ? 'คุณ' : f.by} · {day(f.at)} {clock(f.at)}
            </span>
            {(f.uid === self.uid || staff) && (
              <ConfirmButton class="btn sm ghost" label="ลบ" confirm="ลบเลย?" onConfirm={() => del(f)} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
