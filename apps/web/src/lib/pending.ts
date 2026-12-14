import { MAX_FILE_BYTES, MAX_MSG_CHARS } from '@tangwong/protocol';
import { bytes } from './util';

/** Most files that can wait in the composer (and be sent) at once. */
export const MAX_PENDING = 5;

/**
 * Files chosen, pasted or dropped into the chat wait in the composer until Send.
 * Returns the new waiting list plus a Thai note for each file that was left out.
 */
export function stageFiles(
  current: File[],
  incoming: FileList | File[] | null | undefined,
  maxBytes = MAX_FILE_BYTES,
  maxCount = MAX_PENDING,
): { files: File[]; notes: string[] } {
  const files = [...current];
  const notes: string[] = [];
  let full = false;
  for (const f of Array.from(incoming ?? [])) {
    if (f.size === 0) continue;
    if (f.size > maxBytes) {
      notes.push(`${f.name || 'ไฟล์'} ใหญ่เกิน ${bytes(maxBytes)}`);
    } else if (files.length >= maxCount) {
      full = true;
    } else {
      files.push(f);
    }
  }
  if (full) notes.push(`แนบได้ไม่เกิน ${maxCount} ไฟล์ต่อครั้ง`);
  return { files, notes };
}

/** Upload the waiting files one by one; the ones that failed stay waiting. */
export async function uploadStaged(files: File[], upload: (f: File) => Promise<unknown>): Promise<File[]> {
  const failed: File[] = [];
  for (const f of files) {
    try {
      await upload(f);
    } catch {
      failed.push(f);
    }
  }
  return failed;
}

/** Draft keys are local to one live HouseSession. Never store chat text or File handles in browser storage. */
export const MAX_DRAFTS = 32;
export const MAX_DRAFT_BYTES = MAX_FILE_BYTES * MAX_PENDING;
type Draft = { text: string; files: File[] };

export class ChatDrafts {
  private readonly entries = new Map<string, Draft>();

  get(key: string) {
    return this.entries.get(key);
  }

  /** Keep the most recently edited conversations. Reject oversized batches without discarding existing attachments. */
  save(key: string, change: Partial<Draft>): boolean {
    if (change.text && change.text.length > MAX_MSG_CHARS) return false;
    const old = this.entries.get(key);
    const draft = { text: change.text ?? old?.text ?? '', files: change.files ?? old?.files ?? [] };
    if (change.files?.length) {
      const size = (files: File[]) => files.reduce((total, file) => total + file.size, 0);
      let bytes = size(draft.files);
      for (const [other, entry] of this.entries) if (other !== key) bytes += size(entry.files);
      if (bytes > MAX_DRAFT_BYTES) return false;
    }
    this.entries.delete(key);
    if (!draft.text && !draft.files.length) return true;
    if (this.entries.size >= MAX_DRAFTS) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(key, draft);
    return true;
  }

  forgetRoom(id: number) {
    this.entries.delete(`room:${id}`);
    for (const key of this.entries.keys()) if (key.startsWith(`thr:room:${id}:`)) this.entries.delete(key);
  }

  clear() {
    this.entries.clear();
  }
}
