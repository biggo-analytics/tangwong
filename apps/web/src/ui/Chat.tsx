import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { me } from '../lib/store';
import { clock } from '../lib/util';
import { ensurePerson } from '../world/people';
import { Icon, Portrait } from './common';

export function ChatPanel({
  house,
  onClose,
  onSent,
}: {
  house: HouseSession;
  onClose: () => void;
  onSent: (t: string) => void;
}) {
  const [scope, setScope] = useState<'all' | 'near'>('all');
  const [text, setText] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const msgs = house.chat.value;
  const members = new Map(house.roster.value.map((p) => [p.uid, p]));
  const self = me.value!;

  useEffect(() => {
    house.chatOpen = true;
    house.unread.value = 0;
    input.current?.focus();
  }, []);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [msgs.length]);

  const send = (e: Event) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    house.send({ t: 'chat', text: t, scope });
    onSent(t);
    setText('');
  };

  return (
    <section class="chat px" aria-label="แชทในบ้าน">
      <header>
        <h3>แชทในบ้าน</h3>
        <button type="button" class="icon-btn" aria-label="ปิดแชท" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      <fieldset class="scope" aria-label="ส่งถึง">
        <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')}>
          ทั้งบ้าน
        </button>
        <button type="button" aria-pressed={scope === 'near'} onClick={() => setScope('near')}>
          คนใกล้ ๆ
        </button>
      </fieldset>
      <ol ref={list} aria-live="polite">
        {msgs.length === 0 && <li class="sys">ยังไม่มีข้อความ ทักทายเพื่อนในบ้านได้เลย</li>}
        {msgs.map((m) => {
          const p = members.get(m.uid);
          const pid = ensurePerson(
            m.uid,
            m.name,
            p?.look ??
              (m.uid === self.uid ? self.look : { skin: 2, hair: 1, style: 'short', shirt: 7, pattern: 'none' }),
          );
          return (
            <li key={m.id}>
              <Portrait pid={pid} />
              <div>
                <b>{m.uid === self.uid ? 'คุณ' : m.name}</b>
                <time>
                  {clock(m.at)}
                  {m.scope === 'near' ? ' · คนใกล้ ๆ' : ''}
                </time>
                <p>{m.text}</p>
              </div>
            </li>
          );
        })}
      </ol>
      <form onSubmit={send}>
        <input
          ref={input}
          value={text}
          maxLength={300}
          placeholder={scope === 'near' ? 'กระซิบคนใกล้ ๆ…' : 'พิมพ์แซวเพื่อน…'}
          aria-label="ข้อความ"
          autoComplete="off"
          onInput={(e) => setText((e.target as HTMLInputElement).value)}
        />
        <button type="submit" class="btn sm primary" aria-label="ส่ง">
          <Icon name="send" />
        </button>
      </form>
    </section>
  );
}
