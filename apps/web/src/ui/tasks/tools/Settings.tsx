import { TK_ABOUT_MAX, TK_NAME_MAX } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { Icon } from '../../common';
import { type Board, canAdmin, canEdit, isMember, ME, projects, tk, useRev } from '../data';
import { type Dialog, SavedText, SwitchRow, say, ui } from '../parts';
import { Ask, appear, close, go, Hues, Named, n, Part, Pick, Seg, Switches, Tool } from './kit';

/** The other windows of the board, from its settings. */
const Doors = ({ b }: { b: Board }) => {
  const doors: [Extract<Dialog, { kind: string }>['kind'], string, string, number?][] = [
    ['members', 'friends', 'คนในบอร์ด', b.members.length],
    ['labels', 'tag', 'ป้าย', b.labels.length],
    ['fields', 'sliders', 'ฟิลด์', b.fields.length],
    ['rules', 'sparkle', 'คำสั่งอัตโนมัติ', b.rules.filter((r) => !r.off).length],
    ['activity', 'clock', 'ความเคลื่อนไหว'],
    ['archive', 'pack', 'คลัง'],
    ['io', 'swap', 'นำเข้า / ส่งออก'],
  ];
  return (
    <div class="tkt-doors">
      {doors.map(([kind, icon, label, count]) => (
        <button key={kind} type="button" onClick={() => go({ kind } as Dialog)}>
          <Icon name={icon} />
          <span>{label}</span>
          {!!count && <em>{count}</em>}
        </button>
      ))}
    </div>
  );
};

export function Settings({ b }: { b: Board }) {
  useRev();
  const admin = canAdmin(b);
  const [ask, setAsk] = useState<'' | 'close' | 'del' | 'leave'>('');
  const [copy, setCopy] = useState<{ name: string; all: boolean } | null>(null);
  const edit = (p: Record<string, unknown>) => tk().send({ t: 'tk.board.edit', board: n(b.id), ...p });
  const lastAdmin = admin && b.members.filter((m) => m.role === 'admin').length < 2;
  const end = (t: 'tk.board.del' | 'tk.board.leave') => {
    tk().send({ t, board: n(b.id) });
    close();
    ui.board.value = null;
  };
  const shelf = projects.value.filter((p) => !p.closed || p.id === b.project);

  if (b.closed)
    return (
      <Tool
        title="บอร์ดนี้ปิดอยู่"
        sub={b.name}
        icon="lock"
        foot={
          <button type="button" class="btn" onClick={close}>
            เสร็จ
          </button>
        }
      >
        <p class="tk-hint">ไม่มีใครแก้อะไรได้จนกว่าจะเปิดอีกครั้ง การ์ดและประวัติยังอยู่ครบ คำสั่งอัตโนมัติและการเตือนหยุดไว้</p>
        <Doors b={b} />
        {admin &&
          (ask === 'del' ? (
            <Ask
              text={`ลบ “${b.name}” กับการ์ด ${b.count} ใบ ไฟล์แนบ และประวัติทั้งหมด? กู้คืนไม่ได้`}
              yes="ลบถาวร"
              onNo={() => setAsk('')}
              onYes={() => end('tk.board.del')}
            />
          ) : (
            <div class="tk-row">
              <button
                type="button"
                class="btn primary"
                data-initial-focus
                onClick={() => tk().send({ t: 'tk.board.close', board: n(b.id), on: false })}
              >
                <Icon name="restart" /> เปิดบอร์ดอีกครั้ง
              </button>
              <button type="button" class="btn danger" onClick={() => setAsk('del')}>
                <Icon name="trash" /> ลบถาวร
              </button>
            </div>
          ))}
      </Tool>
    );
  return (
    <Tool title="ตั้งค่าบอร์ด" sub={b.name} icon="cog" size="md">
      <Doors b={b} />
      {admin ? (
        <>
          <Named label="ชื่อบอร์ด">
            <SavedText
              label="ชื่อบอร์ด"
              value={b.name}
              onSave={(v) => v.trim() && edit({ name: v.trim().slice(0, TK_NAME_MAX) })}
            />
          </Named>
          <Named label="รายละเอียด">
            <SavedText
              multi
              label="รายละเอียดของบอร์ด"
              placeholder="บอร์ดนี้ไว้ทำอะไร ใครควรอยู่ในนี้"
              value={b.desc}
              onSave={(v) => edit({ desc: v.slice(0, TK_ABOUT_MAX) })}
            />
          </Named>
          <div class="tk-field">
            วิวของบอร์ด
            <Hues label="วิวของบอร์ด" view={b.id} value={b.color} onPick={(color) => edit({ color })} />
          </div>
          <div class="tk-field">
            โปรเจกต์
            <Pick
              label="โปรเจกต์"
              value={b.project ? String(b.project) : ''}
              options={[
                { v: '', t: 'ไม่อยู่ในโปรเจกต์' },
                ...shelf.map((p) => ({ v: String(p.id), t: p.name })),
                { v: 'new', t: '+ สร้างโปรเจกต์ใหม่…' },
              ]}
              onPick={(v) => (v === 'new' ? go({ kind: 'project' }) : edit({ project: v ? Number(v) : null }))}
            />
          </div>
        </>
      ) : (
        b.desc && <p class="tkt-about">{b.desc}</p>
      )}
      <Switches label="การทำงานของบอร์ด">
        {canEdit(b) && (
          <SwitchRow
            icon="bell"
            label="ติดตามบอร์ดนี้"
            sub="แจ้งฉันเมื่อมีการ์ดใหม่หรือการ์ดเปลี่ยน"
            on={b.watch}
            onChange={(on) => tk().send({ t: 'tk.board.watch', board: n(b.id), on })}
          />
        )}
        <SwitchRow
          icon="eye"
          label="ทุกคนในบ้านเห็นบอร์ดนี้"
          sub={b.vis === 'house' ? 'คนนอกบอร์ดดูได้ แต่แก้ไม่ได้' : 'ตอนนี้เห็นเฉพาะคนในบอร์ด'}
          on={b.vis === 'house'}
          disabled={!admin}
          onChange={(on) => edit({ vis: on ? 'house' : 'members' })}
        />
        <SwitchRow
          icon="target"
          label="ทำงานเป็น Sprint"
          sub="วางแผนเป็นรอบ มีแต้มงาน และกราฟงานที่เหลือ"
          on={b.agile}
          disabled={!admin}
          onChange={(agile) => edit({ agile })}
        />
        <SwitchRow
          icon="copy"
          label="ใช้เป็นเทมเพลต"
          sub="เลือกบอร์ดนี้เป็นแบบได้ตอนสร้างบอร์ดใหม่"
          on={b.tpl}
          disabled={!admin}
          onChange={(tpl) => edit({ tpl })}
        />
      </Switches>
      <Part title="บอร์ดนี้ทั้งบอร์ด">
        {copy ? (
          <form
            class="tkt-box"
            ref={appear}
            onSubmit={(e) => {
              e.preventDefault();
              if (!copy.name.trim()) return;
              tk().copyBoard(n(b.id), copy.name.trim(), copy.all);
              close();
              say('กำลังทำสำเนาบอร์ด');
            }}
          >
            <Named label="ชื่อบอร์ดใหม่">
              <input
                class="tk-in"
                maxLength={TK_NAME_MAX}
                value={copy.name}
                onInput={(e) => setCopy({ ...copy, name: e.currentTarget.value })}
              />
            </Named>
            <Seg
              label="เอาอะไรไปบ้าง"
              value={copy.all ? 'all' : 'frame'}
              options={[
                ['frame', 'โครงอย่างเดียว'],
                ['all', 'พร้อมการ์ด'],
              ]}
              onPick={(v) => setCopy({ ...copy, all: v === 'all' })}
            />
            <p class="tk-hint">
              โครงคือคอลัมน์ ป้าย ฟิลด์ คำสั่งอัตโนมัติ และการ์ดเทมเพลต
              {copy.all && ' การ์ดไปพร้อมรายละเอียดและเช็กลิสต์ แต่ไม่มีคน วันที่ ความคิดเห็น และไฟล์'}
            </p>
            <div class="tk-row">
              <button type="submit" class="btn primary" disabled={!copy.name.trim()}>
                ทำสำเนา
              </button>
              <button type="button" class="btn" onClick={() => setCopy(null)}>
                ยกเลิก
              </button>
            </div>
          </form>
        ) : ask ? (
          <Ask
            text={
              ask === 'close'
                ? `ปิด “${b.name}”? บอร์ดหายจากรายการและแก้ไม่ได้จนกว่าจะเปิดอีกครั้ง ไม่มีอะไรถูกลบ`
                : `ออกจาก “${b.name}”? การ์ดที่เป็นของคุณจะไม่มีคนรับผิดชอบ`
            }
            yes={ask === 'close' ? 'ปิดบอร์ด' : 'ออกจากบอร์ด'}
            onNo={() => setAsk('')}
            onYes={() => {
              if (ask === 'leave') return end('tk.board.leave');
              setAsk('');
              tk().send({ t: 'tk.board.close', board: n(b.id), on: true });
            }}
          />
        ) : (
          <div class="tk-row">
            <button
              type="button"
              class="btn"
              onClick={() => setCopy({ name: `${b.name} (สำเนา)`.slice(0, TK_NAME_MAX), all: false })}
            >
              <Icon name="copy" /> ทำสำเนา
            </button>
            {isMember(b, ME) && !lastAdmin && (
              <button type="button" class="btn" onClick={() => setAsk('leave')}>
                <Icon name="back" /> ออกจากบอร์ด
              </button>
            )}
            {admin && (
              <button type="button" class="btn" onClick={() => setAsk('close')}>
                <Icon name="lock" /> ปิดบอร์ด
              </button>
            )}
          </div>
        )}
        {admin && !copy && !ask && <p class="tk-hint">ลบถาวรได้หลังปิดบอร์ดแล้ว</p>}
      </Part>
    </Tool>
  );
}
