import type { ActItem, ThreadItem } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { plain } from '../lib/markdown';
import { clock, day } from '../lib/util';
import { Ico } from './ChatActions';

type Conv = { ch?: number; with?: string };

/** The ภาพรวม "เธรด" view: every thread this person follows, newest reply first, with what is unread. */
export function ThreadsPane(props: {
  house: HouseSession;
  label: (c: Conv) => string;
  nameOf: (uid: string) => string;
  onOpen: (t: ThreadItem) => void;
}) {
  const items = props.house.followed.value;
  return (
    <div class="chat-scroll cover">
      {items.length === 0 && (
        <p class="cnone">
          ยังไม่มีเธรดที่ติดตาม เธรดที่คุณเริ่ม ตอบ หรือถูกกล่าวถึงจะมาอยู่ที่นี่ เลือก “รับแจ้งเตือนเมื่อมีคำตอบใหม่” ที่ข้อความเพื่อติดตามเพิ่ม
        </p>
      )}
      {items.map((t) => (
        <button type="button" class="orow" key={`${t.with ?? t.ch}:${t.parent.id}`} onClick={() => props.onOpen(t)}>
          <small>{props.label(t)}</small>
          <span class="otxt">
            <b>{t.parent.name || props.nameOf(t.parent.uid)}</b>{' '}
            {t.parent.file ? `แนบไฟล์ ${t.parent.text}` : plain(t.parent.text)}
          </span>
          <small>
            {t.th.n} ตอบกลับ · ล่าสุด {day(t.th.last)} {clock(t.th.last)}
            {t.unread > 0 && <span class="cbadge">{t.unread}</span>}
          </small>
        </button>
      ))}
    </div>
  );
}

const FILTERS = [
  ['all', 'ทั้งหมด'],
  ['mention', 'กล่าวถึง'],
  ['reply', 'ตอบในเธรด'],
  ['rx', 'รีแอ็กชัน'],
] as const;

/** The ภาพรวม "กิจกรรม" view: mentions, replies in followed threads and reactions on your messages. */
export function ActivityPane(props: {
  house: HouseSession;
  label: (c: Conv) => string;
  nameOf: (uid: string) => string;
  onPick: (a: ActItem) => void;
}) {
  const [filter, setFilter] = useState<'all' | ActItem['type']>('all');
  const feed = props.house.act.value;
  // what was new when this opened stays marked while it is read
  const fresh = useRef(new Set(feed.items.filter((i) => !i.read).map((i) => i.id)));
  useEffect(() => {
    for (const i of feed.items) if (!i.read) fresh.current.add(i.id);
    if (feed.unread > 0) props.house.send({ t: 'act.read' });
  }, [feed.unread]);
  const items = feed.items.filter((i) => filter === 'all' || i.type === filter);
  const what = (i: ActItem) =>
    i.type === 'remind'
      ? 'เตือนที่คุณตั้งไว้'
      : i.type === 'mention'
        ? 'กล่าวถึงคุณ'
        : i.type === 'reply'
          ? 'ตอบในเธรดที่คุณติดตาม'
          : `ตอบ ${i.emoji ?? ''} ที่ข้อความของคุณ`;
  return (
    <>
      <div class="fchips">
        {FILTERS.map(([k, label]) => (
          <button type="button" key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label}
            <small>{k === 'all' ? feed.items.length : feed.items.filter((i) => i.type === k).length}</small>
          </button>
        ))}
      </div>
      <div class="chat-scroll cover">
        {items.length === 0 && (
          <p class="cnone">ยังไม่มีกิจกรรม เมื่อมีคนกล่าวถึงคุณด้วย @ ตอบในเธรดที่คุณติดตาม หรือรีแอ็กชันข้อความของคุณ จะขึ้นที่นี่</p>
        )}
        {items.map((i) => (
          <button
            type="button"
            key={i.id}
            class={`orow${fresh.current.has(i.id) ? ' isnew' : ''}`}
            disabled={i.gone}
            onClick={() => props.onPick(i)}
          >
            <small>
              <Ico n={i.type === 'rx' ? 'smile' : i.type === 'reply' ? 'thread' : 'bell'} />
              {i.type !== 'remind' && <b>{props.nameOf(i.actor)}</b>} {what(i)} · {props.label(i)}
            </small>
            <span class="otxt">
              {i.gone ? 'ข้อความถูกลบแล้ว' : i.msg.file ? `แนบไฟล์ ${i.msg.text}` : plain(i.msg.text)}
            </span>
            <small>
              {day(i.at)} {clock(i.at)}
            </small>
          </button>
        ))}
      </div>
    </>
  );
}
