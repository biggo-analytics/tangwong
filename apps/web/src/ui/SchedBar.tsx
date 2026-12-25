import { MAX_MSG_CHARS, SCHED_MAX_AHEAD_MS } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { fromLocalInput, schedWhen, toLocalInput } from '../lib/sched';

/** The messages I have set to post later in this conversation: a yellow bar each, with Edit and Cancel. */
export function SchedBar(props: { house: HouseSession; ch?: number; dm?: string }) {
  const items = props.house.sched.value.filter((s) =>
    props.dm ? s.dm === props.dm : s.dm === undefined && (s.ch ?? 0) === (props.ch ?? 0),
  );
  const [editing, setEditing] = useState<{ id: number; text: string; when: string } | null>(null);
  if (!items.length) return null;
  const save = () => {
    if (!editing) return;
    const text = editing.text.trim();
    const at = fromLocalInput(editing.when);
    const old = items.find((s) => s.id === editing.id);
    setEditing(null);
    if (!old || !text) return;
    props.house.send({
      t: 'sched.edit',
      id: old.id,
      ...(text !== old.text ? { text } : {}),
      ...(at !== null && at !== old.at ? { at } : {}),
    });
  };
  return (
    <div class="schedbars">
      {items.map((s) =>
        editing?.id === s.id ? (
          <form
            key={s.id}
            class="schedbar editing"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <textarea
              aria-label="แก้ข้อความที่ตั้งเวลาไว้"
              maxLength={MAX_MSG_CHARS}
              value={editing.text}
              onInput={(e) => setEditing({ ...editing, text: (e.target as HTMLTextAreaElement).value })}
            />
            <input
              type="datetime-local"
              aria-label="เวลาที่จะส่ง"
              value={editing.when}
              min={toLocalInput(Date.now() + 60_000)}
              max={toLocalInput(Date.now() + SCHED_MAX_AHEAD_MS)}
              onInput={(e) => setEditing({ ...editing, when: (e.target as HTMLInputElement).value })}
            />
            <span class="acts">
              <button type="button" onClick={() => setEditing(null)}>
                ปิด
              </button>
              <button type="submit">บันทึก</button>
            </span>
          </form>
        ) : (
          <div key={s.id} class="schedbar">
            <span class="txt">
              <b>รอส่ง {schedWhen(s.at)}</b> · {s.text.replace(/\s+/g, ' ')}
            </span>
            <span class="acts">
              <button type="button" onClick={() => setEditing({ id: s.id, text: s.text, when: toLocalInput(s.at) })}>
                แก้
              </button>
              <button type="button" onClick={() => props.house.send({ t: 'sched.cancel', id: s.id })}>
                ยกเลิก
              </button>
            </span>
          </div>
        ),
      )}
    </div>
  );
}
