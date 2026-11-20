import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { me } from '../lib/store';
import { clock } from '../lib/util';
import { ensurePerson } from '../world/people';
import { Icon, Portrait } from './common';
import { FileCard, shareFiles } from './Files';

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
  const [over, setOver] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const picker = useRef<HTMLInputElement>(null);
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
    <section
      class={`chat px${over ? ' dropping' : ''}`}
      aria-label="แชทในบ้าน"
      onDragOver={(e) => {
        if (!e.dataTransfer?.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer?.files.length) return;
        e.preventDefault();
        setOver(false);
        void shareFiles(house, e.dataTransfer.files);
      }}
    >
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
                {m.file ? <FileCard house={house.id} file={m.file} /> : <p>{m.text}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <form onSubmit={send}>
        <button
          type="button"
          class="icon-btn"
          aria-label="แนบไฟล์ (หรือวาง/ลากไฟล์มาที่แชท)"
          onClick={() => picker.current?.click()}
        >
          <Icon name="clip" />
        </button>
        <input
          ref={picker}
          type="file"
          multiple
          class="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const el = e.target as HTMLInputElement;
            void shareFiles(house, el.files).finally(() => {
              el.value = '';
            });
          }}
        />
        <input
          ref={input}
          onPaste={(e) => {
            const files = e.clipboardData?.files;
            if (files?.length) {
              e.preventDefault();
              void shareFiles(house, files);
            }
          }}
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
