import { useSignal } from '@preact/signals';
import type { Note } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { noteText } from './NoteText';

interface SubmittedPictures {
  ids: readonly string[];
  onConfirmed: () => void;
}

function samePictures(actual: readonly string[] = [], sent: readonly string[] = []) {
  return actual.length === sent.length && actual.every((id, i) => id === sent[i]);
}

/** Keep each composer independent. Only an echo in its own list can clear the submitted draft. */
export function useNoteDraft(
  house: HouseSession,
  uid: string,
  notes: readonly Pick<Note, 'id' | 'uid' | 'text' | 'pics'>[],
  kind: 'board' | 'desk',
) {
  const [text, setText] = useState('');
  const sending = useSignal<{ after: number; text: string; pictures?: SubmittedPictures } | null>(null);
  const pending = sending.value;
  const connected = house.status.value === 'open';
  const error = house.lastError.value;

  useEffect(() => {
    if (!pending) return;
    const confirmed = notes.some(
      (n) =>
        n.uid === uid && n.id > pending.after && n.text === pending.text && samePictures(n.pics, pending.pictures?.ids),
    );
    if (!confirmed) return;
    sending.value = null;
    pending.pictures?.onConfirmed();
    setText((cur) => (noteText(cur) === pending.text ? '' : cur));
  }, [pending, notes, uid, sending]);

  useEffect(() => {
    const deskError = kind === 'desk' && (error === 'no_desk' || error?.startsWith('desknote_'));
    if (
      !connected ||
      error === 'bad_message' ||
      error === 'bad_pics' ||
      error === 'empty_note' ||
      error === 'rate_limited' ||
      deskError
    )
      sending.value = null;
  }, [connected, error, kind, sending]);

  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => {
      if (sending.peek() !== pending) return;
      sending.value = null;
      toast('ยังยืนยันการแปะโน้ตไม่ได้ ตรวจรายการก่อนแปะซ้ำ');
    }, 10_000);
    return () => clearTimeout(timer);
  }, [pending, sending]);

  function begin(body: string, pictures?: SubmittedPictures) {
    // Guard synchronously as a second submit can arrive before the button re-renders.
    if (sending.peek()) return false;
    if (house.status.peek() !== 'open') {
      toast('ยังไม่ได้เชื่อมต่อ ข้อความของคุณยังอยู่ ลองกดแปะอีกครั้ง');
      return false;
    }
    sending.value = { text: body, pictures, after: notes.reduce((max, n) => Math.max(max, n.id), 0) };
    return true;
  }
  return { text, setText, begin, pending: !!pending };
}
