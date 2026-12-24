import { signal } from '@preact/signals';
import type { ResetEnd, ResetRequest } from '@tangwong/protocol';
import { t } from './i18n';
import { me, toast } from './store';

/** The table whose "ชวนเพื่อน" picker is open (null: closed). The header opens it, the house screen shows it. */
export const invitePicker = signal<string | null>(null);

/** The open "start over" request of the table on screen (null: none). Set by the table connection. */
export const resetReq = signal<ResetRequest | null>(null);

/** A request came in or changed. People who were part of a dropped request are told why; everyone else just sees it go. */
export function onResetReq(req: ResetRequest | null, ended?: { reason: ResetEnd; name: string }) {
  const before = resetReq.peek();
  resetReq.value = req;
  const mine = me.peek()?.uid;
  if (!ended || !before?.voters.some((x) => x.uid === mine)) return;
  const who = ended.name;
  toast(
    {
      no: t(`${who} ไม่ตกลง ยกเลิกคำขอเริ่มใหม่`, `${who} said no, start over cancelled`),
      cancel: t(`${who} ยกเลิกคำขอเริ่มใหม่`, `${who} cancelled the start-over request`),
      timeout: t('ไม่ครบใน 30 วินาที ยกเลิกคำขอเริ่มใหม่', 'Not everyone answered in 30 s, start over cancelled'),
      left: t('มีคนลุกหรือนั่งเพิ่ม ยกเลิกคำขอเริ่มใหม่', 'Someone left or sat down, start over cancelled'),
    }[ended.reason],
  );
}
