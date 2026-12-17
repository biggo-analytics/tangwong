import type { WorkItem, WorkPerson } from '@tangwong/meeting';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import '../styles/desk-note.css';
import { ConfirmButton, Icon, Modal } from './common';
import { WorkLink } from './DailyWork';
import { VoiceDraft } from './VoiceDraft';

const prefix = '📌 ฝากที่โต๊ะ';
const footer = /\n\[งาน ([a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})\]$/i;

/** Only our last line is metadata. Old clients still have a readable description in the DM. */
export function deskBody(text: string) {
  return text.startsWith(prefix) ? text.replace(footer, '') : text;
}

export function DeskWork({ house, text }: { house: HouseSession; text: string }) {
  const id = text.startsWith(prefix) && footer.exec(text)?.[1];
  return id ? <WorkLink house={house} id={id} /> : null;
}

export function DeskInbox({ house, onOpen }: { house: HouseSession; onOpen: (dm: string, id: number) => void }) {
  const waiting = house.dms.value.filter((d) => d.unread && d.deskId);
  const first = waiting[0];
  if (!first?.deskId) return null;
  return (
    <button
      type="button"
      class="dk on"
      aria-label={`ข้อความฝากที่โต๊ะจาก ${waiting.length} คน`}
      onClick={() => onOpen(first.peer, first.deskId!)}
    >
      <Icon name="desk" />
      <small>ฝากที่โต๊ะ</small>
      <i class="nbadge">{waiting.length}</i>
    </button>
  );
}

/** The desk is only the entry point. Address the original recipient even if desk ownership changes. */
export function DeskNote({
  house,
  to,
  micOn,
  onClose,
}: {
  house: HouseSession;
  to: WorkPerson;
  micOn: boolean;
  onClose: () => void;
}) {
  const [text, setText] = useState('');
  const [items, setItems] = useState<WorkItem[]>();
  const [loading, setLoading] = useState(false);
  const [id, setId] = useState('');
  const [pending, setPending] = useState<{ text: string; after: number }>();
  const connected = house.status.value === 'open';
  const last = house.dms.value.find((d) => d.peer === to.uid)?.last;
  const task = items?.find((item) => item.id === id);
  const body = text.replace(/[^\P{Cc}\n\t]/gu, ' ').trim();

  // An accepted DM is echoed by the server. Preserve the draft when delivery cannot be confirmed.
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => {
      setPending(undefined);
      toast('ยังยืนยันการส่งไม่ได้ ตรวจแชทส่วนตัวก่อนส่งซ้ำ');
    }, 10000);
    return () => clearTimeout(timer);
  }, [pending]);
  useEffect(() => {
    if (pending && last && last.id > pending.after && last.uid === house.uid && last.text === pending.text) {
      onClose();
      toast('ฝากข้อความในแชทส่วนตัวแล้ว');
    }
  }, [pending, last]);

  async function load() {
    setLoading(true);
    const reply = await house.ask<'work'>({ t: 'work', action: { kind: 'list' } });
    setLoading(false);
    if (!reply?.items) return toast(reply?.error ?? 'โหลดงานไม่ได้ ลองอีกครั้ง');
    setItems(reply.items);
  }

  function send() {
    if (!connected || !body || pending) return;
    const msg = `${prefix}\n${body}${task ? `\nงานที่เกี่ยวข้อง · ${task.title}\n[งาน ${task.id}]` : ''}`;
    setPending({ text: msg, after: last?.id ?? 0 });
    house.send({ t: 'dm', to: to.uid, text: msg });
  }

  return (
    <Modal
      open
      sheet
      size="sm"
      icon="desk"
      title={`ฝากข้อความถึง${to.name}`}
      sub="ส่งในแชทส่วนตัว เห็นเฉพาะคุณกับผู้รับ"
      onClose={onClose}
    >
      <div class="profile desk-note field">
        <label class="field">
          ข้อความฝากที่โต๊ะ
          <textarea
            rows={4}
            maxLength={300}
            placeholder="ฝากคำถามหรือสิ่งที่อยากให้ช่วย ไม่เกิน 300 ตัวอักษร"
            disabled={!!pending}
            value={text}
            onInput={(e) => setText(e.currentTarget.value)}
          />
        </label>
        {!pending &&
          (micOn ? (
            <small>ปิดไมค์ในบ้านก่อนพูดข้อความส่วนตัว</small>
          ) : (
            <VoiceDraft
              privateMic
              onInsert={(part) => {
                const next = [text.trimEnd(), part].filter(Boolean).join('\n');
                if (next.length > 300) return false;
                setText(next);
                return true;
              }}
            />
          ))}
        {!items ? (
          <button type="button" class="btn sm" disabled={!connected || loading || !!pending} onClick={load}>
            {loading ? 'กำลังโหลดงาน…' : 'แนบงานจากสแตนด์อัป'}
          </button>
        ) : items.length ? (
          <label class="field">
            งานที่เกี่ยวข้อง
            <select value={id} disabled={!!pending} onChange={(e) => setId(e.currentTarget.value)}>
              <option value="">ไม่แนบงาน</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.owner.name} · {i.title}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <small>ยังไม่มีงานจากสแตนด์อัป</small>
        )}
        {!connected && <small role="status">รอเชื่อมต่อบ้านก่อนส่ง</small>}
        <ConfirmButton
          class="btn primary"
          label={pending ? 'กำลังส่ง…' : 'ส่งข้อความส่วนตัว'}
          confirm={`ยืนยันส่งถึง${to.name}`}
          disabled={!connected || !body || !!pending}
          onConfirm={send}
        />
      </div>
    </Modal>
  );
}
