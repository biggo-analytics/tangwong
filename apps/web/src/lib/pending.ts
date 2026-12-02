import { MAX_FILE_BYTES } from '@tangwong/protocol';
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
