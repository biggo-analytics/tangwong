import {
  type Channel,
  LV_DAY_MINS,
  LV_STEPS_MAX,
  LV_TYPES_MAX,
  type LvCfg,
  type LvGroup,
  type LvPart,
  type LvReq,
  type LvState,
  type LvStep,
  type LvType,
  lvMinutes,
  type Member,
  type RoleDef,
} from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import '../styles/leave.css';
import { Icon, Modal, useOutsideClose } from './common';
import { SettingGroup } from './Push';

// Leave requests (ADR 0043): the form, my requests, what waits for me, and the settings for people with "จัดการฟอร์ม".

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const day = (d: string) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const range = (a: string, b: string) => (a === b ? day(a) : `${day(a)}–${day(b)}`);
/** Working minutes as days, or hours when it is less than half a day apart from whole hours. */
const length = (mins: number) =>
  mins % (LV_DAY_MINS / 2) === 0 ? `${mins / LV_DAY_MINS} วัน` : `${Math.round((mins / 60) * 10) / 10} ชม.`;
const days = (mins: number) => Math.round((mins / LV_DAY_MINS) * 100) / 100;

const ERRORS: Record<string, string> = {
  lv_off: 'บ้านนี้ยังไม่เปิดใช้ฟอร์มลา',
  lv_forbidden: 'คุณไม่มีสิทธิ์ทำสิ่งนี้',
  lv_type: 'ประเภทการลาไม่ถูกต้อง หรือชื่อซ้ำกัน',
  lv_range: 'ช่วงวันที่หรือเวลาไม่ถูกต้อง',
  lv_noworkday: 'ช่วงนี้ไม่มีวันทำงาน (ไม่นับเสาร์อาทิตย์)',
  lv_hourly: 'ประเภทนี้ลาเป็นชั่วโมงไม่ได้',
  lv_advance: 'ต้องขอล่วงหน้าตามที่ประเภทนี้กำหนด',
  lv_balance: 'วันลาไม่พอ',
  lv_limit: 'ขอลาครบจำนวนต่อปีแล้ว',
  lv_gone: 'คำขอนี้ไม่อยู่แล้ว หรือคุณไม่ได้อยู่ในสายอนุมัติ',
  lv_step: 'ขั้นอนุมัติต้องเป็นบทบาทหรือคนที่มีสิทธิ์ "อนุมัติการลา"',
  lv_room: 'เลือกห้องแชทที่ใช้ได้',
  lv_bad: 'ข้อมูลไม่ถูกต้อง',
  lv_loop: 'หัวหน้าห้ามวนกลับมาที่คนเดิม',
};
const STATUS: Record<LvReq['status'], string> = {
  wait: 'รออนุมัติ',
  ok: 'อนุมัติแล้ว',
  no: 'ไม่อนุมัติ',
  cancelled: 'ยกเลิกแล้ว',
};
const PARTS: [LvPart, string][] = [
  ['full', 'เต็มวันทุกวัน'],
  ['pm', 'วันแรกครึ่งบ่าย'],
  ['am', 'วันสุดท้ายครึ่งเช้า'],
  ['hours', 'ระบุเวลา (ลาเป็นชั่วโมง)'],
];
const STEP_KINDS: [LvStep['kind'], string][] = [
  ['lead', 'หัวหน้าของคนขอ'],
  ['role', 'บทบาท'],
  ['member', 'คนที่ระบุ'],
  ['owner', 'เจ้าของบ้าน'],
];

/** A dropdown that opens a popover list under its button (not a native select). */
function Pick(props: {
  label: string;
  value: string;
  items: { id: string; text: string; hint?: string; on: boolean }[];
  onPick: (id: string) => void;
  empty?: string;
  up?: boolean;
  /** Several can be ticked: the list stays open. */
  multi?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  return (
    <div class="lvpick" ref={box}>
      <button
        type="button"
        class="lvdd"
        aria-label={props.label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <b>{props.value}</b>
        <Icon name="down" />
      </button>
      {open && (
        <div
          class={props.up ? 'lvpop up' : 'lvpop'}
          role="listbox"
          aria-label={props.label}
          aria-multiselectable={props.multi || undefined}
        >
          {!props.items.length && <p class="muted">{props.empty ?? 'ไม่มีรายการ'}</p>}
          {props.items.map((i) => (
            <button
              type="button"
              role="option"
              aria-selected={i.on}
              class={i.on ? 'on' : ''}
              key={i.id}
              onClick={() => {
                props.onPick(i.id);
                if (!props.multi) setOpen(false);
              }}
            >
              <span>
                {i.text}
                {i.hint && <small>{i.hint}</small>}
              </span>
              {i.on && <Icon name="check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Field(props: { label: string; children: ComponentChildren }) {
  return (
    <div class="lvfield">
      <small>{props.label}</small>
      {props.children}
    </div>
  );
}

function Balance({ st, year }: { st: LvState; year: number }) {
  return (
    <div class="lvbal">
      {st.cfg.types.map((t) => {
        const u = st.used[year]?.[t.id];
        const left = t.days - ((u?.used ?? 0) + (u?.wait ?? 0)) / LV_DAY_MINS;
        return (
          <div key={t.id}>
            <b>
              {Math.round(left * 100) / 100}
              <span> / {t.days}</span>
            </b>
            <small>{t.name}</small>
          </div>
        );
      })}
    </div>
  );
}

function RequestForm({ house, st, goto }: { house: HouseSession; st: LvState; goto: (tab: string) => void }) {
  const types = st.cfg.types;
  const [type, setType] = useState(types[0]?.id ?? 0);
  const [from, setFrom] = useState(st.today);
  const [to, setTo] = useState(st.today);
  const [part, setPart] = useState<LvPart>('full');
  const [t1, setT1] = useState('13:00');
  const [t2, setT2] = useState('16:00');
  const [why, setWhy] = useState('');
  const t = types.find((x) => x.id === type) ?? types[0];
  if (!t) return <p class="lvnote">ยังไม่มีประเภทการลา ให้ผู้ดูแลตั้งที่แท็บ กฎวันลา</p>;
  const hours = part === 'hours';
  const end = hours ? from : to;
  const mins = lvMinutes({ from, to: end, part, t1, t2 });
  const year = Number(from.slice(0, 4));
  const u = st.used[year]?.[t.id];
  const rest = t.days * LV_DAY_MINS - (u?.used ?? 0) - (u?.wait ?? 0) - (mins ?? 0);
  const ok = !!mins && rest >= 0 && why.trim().length > 0;
  return (
    <>
      <h6>วันลาที่เหลือปี {year + 543}</h6>
      <Balance st={st} year={year} />
      <h6>รายละเอียด</h6>
      <div class="lvgrp">
        <Field label="ประเภท">
          <Pick
            label="ประเภทการลา"
            value={`${t.name}${t.mode === 'auto' ? ' (ลาได้เลย)' : ' (ต้องอนุมัติ)'}`}
            items={types.map((x) => ({
              id: String(x.id),
              text: x.name,
              hint: x.mode === 'auto' ? 'ลาได้เลย' : 'ต้องอนุมัติ',
              on: x.id === t.id,
            }))}
            onPick={(id) => {
              setType(Number(id));
              if (!types.find((x) => x.id === Number(id))?.hourly && part === 'hours') setPart('full');
            }}
          />
        </Field>
        <Field label={hours ? 'วันที่' : 'เริ่ม'}>
          <input
            class="lvin"
            aria-label={hours ? 'วันที่' : 'เริ่ม'}
            type="date"
            value={from}
            onInput={(e) => {
              const v = (e.target as HTMLInputElement).value;
              setFrom(v);
              if (to < v) setTo(v);
            }}
          />
        </Field>
        {!hours && (
          <Field label="ถึง">
            <input
              class="lvin"
              aria-label="ถึง"
              type="date"
              value={to}
              min={from}
              onInput={(e) => setTo((e.target as HTMLInputElement).value)}
            />
          </Field>
        )}
        <Field label="ช่วงเวลา">
          <Pick
            label="ช่วงเวลา"
            value={PARTS.find((p) => p[0] === part)?.[1] ?? ''}
            items={PARTS.filter((p) => p[0] !== 'hours' || t.hourly).map(([id, text]) => ({
              id,
              text,
              on: id === part,
            }))}
            onPick={(id) => setPart(id as LvPart)}
          />
        </Field>
        {hours && (
          <div class="lvtimes">
            <Field label="ตั้งแต่">
              <input
                class="lvin"
                aria-label="ตั้งแต่เวลา"
                type="time"
                step="1800"
                value={t1}
                onInput={(e) => setT1((e.target as HTMLInputElement).value)}
              />
            </Field>
            <Field label="ถึง">
              <input
                class="lvin"
                aria-label="ถึงเวลา"
                type="time"
                step="1800"
                value={t2}
                onInput={(e) => setT2((e.target as HTMLInputElement).value)}
              />
            </Field>
          </div>
        )}
        <Field label="เหตุผล">
          <input
            class="lvin"
            aria-label="เหตุผล"
            value={why}
            maxLength={300}
            placeholder="เช่น กลับบ้านต่างจังหวัด"
            onInput={(e) => setWhy((e.target as HTMLInputElement).value)}
          />
        </Field>
      </div>
      <p class="lvcalc" aria-live="polite">
        {mins === undefined
          ? 'ช่วงวันที่หรือเวลาไม่ถูกต้อง'
          : mins === 0
            ? 'ช่วงนี้ไม่มีวันทำงาน (ไม่นับเสาร์อาทิตย์)'
            : `นับเป็น ${length(mins)}${hours ? ` = ${days(mins)} วัน (1 วัน = 8 ชม. ไม่นับพักเที่ยง 12–13 น.)` : ' (ไม่นับเสาร์อาทิตย์)'} · เหลือหลังลา ${days(rest)} วัน`}
      </p>
      <p class="lvnote">
        {t.mode === 'auto'
          ? 'ประเภทนี้ลาได้เลย ไม่ต้องรออนุมัติ ระบบแจ้งหัวหน้าและลงห้องที่เลือกไว้ให้'
          : `ส่งให้ผู้อนุมัติ${t.advance ? ` · ต้องขอล่วงหน้าอย่างน้อย ${t.advance} วัน` : ''}`}
      </p>
      {rest < 0 && mins ? <p class="lvbad">วันลาไม่พอ</p> : null}
      <button
        type="button"
        class="btn primary lvsend"
        disabled={!ok}
        onClick={() => {
          house.send({
            t: 'lv',
            action: {
              op: 'new',
              type: t.id,
              from,
              to: end,
              part,
              ...(hours ? { t1, t2 } : {}),
              reason: why.trim(),
            },
          });
          setWhy('');
          goto('mine');
        }}
      >
        {t.mode === 'auto' ? 'แจ้งลา' : 'ส่งคำขอ'}
      </button>
    </>
  );
}

function Pill({ r }: { r: LvReq }) {
  const text = r.status === 'ok' && r.auto ? 'ลาแล้ว (ไม่ต้องอนุมัติ)' : STATUS[r.status];
  return <span class={`lvpill ${r.status}`}>{text}</span>;
}

function Card(props: { r: LvReq; st: LvState; children?: ComponentChildren; who?: boolean }) {
  const { r, st } = props;
  const name = st.cfg.types.find((t) => t.id === r.type)?.name ?? 'ประเภทที่ลบแล้ว';
  return (
    <div class={`lvcard ${r.status}`}>
      <div class="lvhd">
        <b>
          {name}
          {props.who ? ` · ${r.name}` : ''}
        </b>
        <Pill r={r} />
      </div>
      <p>
        {range(r.from, r.to)} · {length(r.mins)}
        {r.part === 'hours' && r.t1 ? ` · ${r.t1}–${r.t2}` : ''}
      </p>
      {r.reason && <p class="lvwhy">“{r.reason}”</p>}
      {r.status === 'wait' && r.steps > 1 && (
        <p class="lvstep">
          ขั้นที่ {r.step + 1} จาก {r.steps}
        </p>
      )}
      {r.note && <p class="lvwhy">เหตุผลที่ไม่อนุมัติ: {r.note}</p>}
      {r.by && r.status !== 'wait' && r.status !== 'cancelled' && <p class="lvstep">โดย {r.by}</p>}
      {props.children}
    </div>
  );
}

function Mine({ house, st }: { house: HouseSession; st: LvState }) {
  if (!st.mine.length) return <p class="lvempty">ยังไม่มีคำขอ ไปที่แท็บ ขอลา</p>;
  return (
    <>
      {st.mine.map((r) => (
        <Card key={r.id} r={r} st={st}>
          {r.status === 'wait' && (
            <button
              type="button"
              class="btn lvsmall"
              onClick={() => house.send({ t: 'lv', action: { op: 'cancel', id: r.id } })}
            >
              ยกเลิกคำขอ
            </button>
          )}
        </Card>
      ))}
    </>
  );
}

function Inbox({ house, st }: { house: HouseSession; st: LvState }) {
  const [refusing, setRefusing] = useState<number | null>(null);
  const [note, setNote] = useState('');
  if (!st.inbox.length) return <p class="lvempty">ไม่มีคำขอรออนุมัติ</p>;
  return (
    <>
      {st.inbox.map((r) => {
        return (
          <Card key={r.id} r={r} st={st} who>
            {refusing === r.id ? (
              <div class="lvrefuse">
                <input
                  class="lvin"
                  aria-label="เหตุผลที่ไม่อนุมัติ"
                  value={note}
                  maxLength={300}
                  placeholder="เหตุผลที่ไม่อนุมัติ (ไม่ใส่ก็ได้)"
                  onInput={(e) => setNote((e.target as HTMLInputElement).value)}
                />
                <button
                  type="button"
                  class="btn lvsmall"
                  onClick={() => {
                    house.send({
                      t: 'lv',
                      action: { op: 'decide', id: r.id, ok: false, ...(note.trim() ? { note: note.trim() } : {}) },
                    });
                    setRefusing(null);
                    setNote('');
                  }}
                >
                  ยืนยันไม่อนุมัติ
                </button>
              </div>
            ) : (
              <div class="lvacts">
                <button
                  type="button"
                  class="btn primary lvsmall"
                  onClick={() => house.send({ t: 'lv', action: { op: 'decide', id: r.id, ok: true } })}
                >
                  อนุมัติ
                </button>
                <button type="button" class="btn lvsmall" onClick={() => setRefusing(r.id)}>
                  ไม่อนุมัติ
                </button>
              </div>
            )}
          </Card>
        );
      })}
    </>
  );
}

/** A switch row in the house settings style. */
function Switch(props: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label class="nsrow">
      <span class="bp-t">
        <b>{props.label}</b>
        <small>{props.hint}</small>
      </span>
      <input
        type="checkbox"
        class="tg"
        aria-label={props.label}
        checked={props.on}
        onChange={(e) => props.onChange((e.target as HTMLInputElement).checked)}
      />
    </label>
  );
}

type TypeDraft = Omit<LvType, 'id'> & { id?: number };

function Rules({ house, st }: { house: HouseSession; st: LvState }) {
  const [on, setOn] = useState(st.cfg.on);
  const [types, setTypes] = useState<TypeDraft[]>(st.cfg.types);
  const edit = (i: number, patch: Partial<TypeDraft>) =>
    setTypes(types.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const save = () =>
    house.send({
      t: 'lv',
      action: { op: 'cfg', on, types: types.filter((x) => x.name.trim()), steps: st.cfg.steps, room: st.cfg.room },
    });
  return (
    <>
      <SettingGroup title="ฟอร์มลา">
        <Switch label="เปิดใช้ฟอร์มลาในบ้านนี้" hint="ทุกคนในบ้านขอลาได้เมื่อเปิด" on={on} onChange={setOn} />
      </SettingGroup>
      <p class="lvnote">แต่ละประเภทเลือกได้ว่า ต้องอนุมัติ หรือ ลาได้เลย (ไม่ต้องรอ แค่แจ้งให้รู้)</p>
      {types.map((x, i) => (
        <SettingGroup key={x.id ?? `n${i}`} title={x.name || 'ประเภทใหม่'}>
          <div class="lvgrp">
            <Field label="ชื่อประเภท">
              <input
                class="lvin"
                aria-label="ชื่อประเภท"
                value={x.name}
                maxLength={30}
                onInput={(e) => edit(i, { name: (e.target as HTMLInputElement).value })}
              />
            </Field>
            <Field label="วันต่อปี">
              <input
                class="lvin"
                aria-label="วันต่อปี"
                type="number"
                min="0"
                max="366"
                value={x.days}
                onInput={(e) =>
                  edit(i, { days: Math.max(0, Math.min(366, Number((e.target as HTMLInputElement).value) || 0)) })
                }
              />
            </Field>
            <Field label="ขอล่วงหน้า (วัน)">
              <input
                class="lvin"
                aria-label="ขอล่วงหน้า (วัน)"
                type="number"
                min="0"
                max="60"
                value={x.advance}
                onInput={(e) =>
                  edit(i, { advance: Math.max(0, Math.min(60, Number((e.target as HTMLInputElement).value) || 0)) })
                }
              />
            </Field>
          </div>
          <Switch
            label="ต้องอนุมัติ"
            hint={x.mode === 'approve' ? 'รอผู้อนุมัติ' : 'ลาได้เลย แจ้งหัวหน้าเท่านั้น'}
            on={x.mode === 'approve'}
            onChange={(v) => edit(i, { mode: v ? 'approve' : 'auto' })}
          />
          <Switch
            label="ลาเป็นชั่วโมงได้"
            hint="1 วัน = 8 ชม. ไม่นับพักเที่ยง 12–13 น."
            on={x.hourly}
            onChange={(v) => edit(i, { hourly: v })}
          />
          <button type="button" class="lvdel" onClick={() => setTypes(types.filter((_, k) => k !== i))}>
            <Icon name="trash" /> ลบประเภทนี้
          </button>
        </SettingGroup>
      ))}
      {types.length < LV_TYPES_MAX && (
        <button
          type="button"
          class="btn lvadd"
          onClick={() => setTypes([...types, { name: '', days: 0, mode: 'approve', advance: 0, hourly: false }])}
        >
          <Icon name="plus" /> เพิ่มประเภทการลา
        </button>
      )}
      <p class="lvnote">
        ค่าเริ่มต้นตามกฎหมายแรงงาน: ป่วย 30 วันที่ได้ค่าจ้าง · กิจอย่างน้อย 3 วัน · พักร้อนอย่างน้อย 6 วันเมื่อทำงานครบ 1 ปี
      </p>
      <button type="button" class="btn primary lvsend" onClick={save}>
        บันทึกกฎวันลา
      </button>
    </>
  );
}

function TeamEditor(props: { house: HouseSession; group?: LvGroup; members: Member[]; approvers: Member[] }) {
  const { house, group, members, approvers } = props;
  const [name, setName] = useState(group?.name ?? '');
  const [head, setHead] = useState<string | null>(group?.head ?? null);
  const [people, setPeople] = useState<string[]>(group?.members ?? []);
  const who = (uid: string) => members.find((m) => m.uid === uid)?.name ?? 'อดีตสมาชิก';
  return (
    <div class="lvteam">
      <Field label="ชื่อทีม">
        <input
          class="lvin"
          aria-label="ชื่อทีม"
          value={name}
          maxLength={30}
          placeholder="เช่น ดีไซน์ พัฒนา"
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
        />
      </Field>
      <Field label="หัวหน้าทีม">
        <Pick
          label="หัวหน้าทีม"
          value={head ? who(head) : 'ไม่มี'}
          empty="ยังไม่มีใครที่มีสิทธิ์ อนุมัติการลา"
          items={[
            { id: '', text: 'ไม่มี', on: head === null },
            ...approvers.map((m) => ({ id: m.uid, text: m.name, on: m.uid === head })),
          ]}
          onPick={(id) => setHead(id || null)}
        />
      </Field>
      <Field label="คนในทีม">
        <Pick
          label="คนในทีม"
          value={people.length ? `${people.length} คน` : 'ยังไม่มี'}
          multi
          up
          items={members.map((m) => ({ id: m.uid, text: m.name, on: people.includes(m.uid) }))}
          onPick={(id) => setPeople(people.includes(id) ? people.filter((x) => x !== id) : [...people, id])}
        />
      </Field>
      <div class="lvacts">
        <button
          type="button"
          class="btn primary lvsmall"
          disabled={!name.trim()}
          onClick={() =>
            house.send({
              t: 'lv',
              action: { op: 'group', ...(group ? { id: group.id } : {}), name: name.trim(), head, members: people },
            })
          }
        >
          {group ? 'บันทึกทีม' : 'เพิ่มทีม'}
        </button>
        {group && (
          <button
            type="button"
            class="btn lvsmall"
            onClick={() => house.send({ t: 'lv', action: { op: 'group.del', id: group.id } })}
          >
            ลบทีม
          </button>
        )}
      </div>
    </div>
  );
}

function Flow(props: { house: HouseSession; st: LvState; members: Member[]; roles: RoleDef[]; channels: Channel[] }) {
  const { house, st, members, roles, channels } = props;
  const [steps, setSteps] = useState<LvStep[]>(st.cfg.steps);
  const [room, setRoom] = useState<number | null>(st.cfg.room);
  const name = (uid: string) => members.find((m) => m.uid === uid)?.name ?? 'อดีตสมาชิก';
  const approvers = members.filter((m) => m.role === 'owner' || house.permsOf(m.uid).has('leave.approve'));
  const approverRoles = roles.filter((r) => r.perms.includes('leave.approve'));
  const setStep = (i: number, s: LvStep) => setSteps(steps.map((x, k) => (k === i ? s : x)));
  const rooms = channels.filter((c) => !c.group);
  const save = () => house.send({ t: 'lv', action: { op: 'cfg', on: st.cfg.on, types: st.cfg.types, steps, room } });
  return (
    <>
      <p class="lvnote">คำขอผ่านทีละขั้น ขั้นละหนึ่งคนอนุมัติก็พอ ขั้นที่ไม่มีใครเลยจะถูกข้าม ถ้าไม่เหลือขั้นเลย เจ้าของบ้านอนุมัติ</p>
      {steps.map((s, i) => (
        <div class="lvstepbox" key={`${i}-${s.kind}`}>
          <span class="lvn">{i + 1}</span>
          <div class="lvgrp">
            <Pick
              label={`ขั้นที่ ${i + 1}`}
              value={STEP_KINDS.find((k) => k[0] === s.kind)?.[1] ?? ''}
              items={STEP_KINDS.map(([id, text]) => ({ id, text, on: id === s.kind }))}
              onPick={(id) => setStep(i, { kind: id as LvStep['kind'] })}
            />
            {s.kind === 'role' && (
              <Pick
                label="บทบาท"
                value={roles.find((r) => r.id === s.ref)?.name ?? 'เลือกบทบาท'}
                empty="ยังไม่มีบทบาทที่มีสิทธิ์ อนุมัติการลา"
                items={approverRoles.map((r) => ({ id: r.id, text: r.name, on: r.id === s.ref }))}
                onPick={(id) => setStep(i, { kind: 'role', ref: id })}
              />
            )}
            {s.kind === 'member' && (
              <Pick
                label="คนที่ระบุ"
                value={s.ref ? name(s.ref) : 'เลือกคน'}
                empty="ยังไม่มีใครที่มีสิทธิ์ อนุมัติการลา"
                items={approvers.map((m) => ({ id: m.uid, text: m.name, on: m.uid === s.ref }))}
                onPick={(id) => setStep(i, { kind: 'member', ref: id })}
              />
            )}
          </div>
          <button
            type="button"
            class="lvx"
            aria-label={`เอาขั้นที่ ${i + 1} ออก`}
            onClick={() => setSteps(steps.filter((_, k) => k !== i))}
          >
            <Icon name="close" />
          </button>
        </div>
      ))}
      {steps.length < LV_STEPS_MAX && (
        <button type="button" class="btn lvadd" onClick={() => setSteps([...steps, { kind: 'lead' }])}>
          <Icon name="plus" /> เพิ่มขั้น
        </button>
      )}
      <h6>ลงการ์ดคำขอที่ห้อง</h6>
      <Pick
        label="ห้องแชทที่ลงการ์ด"
        value={room === null ? 'ไม่ลงห้อง' : `# ${rooms.find((c) => c.id === room)?.name ?? '?'}`}
        up
        items={[
          { id: '', text: 'ไม่ลงห้อง', on: room === null },
          ...rooms.map((c) => ({ id: String(c.id), text: `# ${c.name}`, on: c.id === room })),
        ]}
        onPick={(id) => setRoom(id ? Number(id) : null)}
      />
      <p class="lvnote">การ์ดบอกชื่อ ประเภท วัน และสถานะ ไม่บอกเหตุผล คนที่อ่านห้องนั้นจะรู้ว่าใครลา ถ้าไม่อยากให้ทุกคนรู้ ใช้ห้องส่วนตัว</p>
      <button type="button" class="btn primary lvsend" onClick={save}>
        บันทึกผู้อนุมัติ
      </button>
      <h6>ทีมและหัวหน้าทีม</h6>
      <p class="lvnote">
        หัวหน้าทีมเห็นและอนุมัติคำขอของคนในทีมตัวเอง หัวหน้าต้องมีสิทธิ์ อนุมัติการลา คนหนึ่งอยู่ได้ทีมเดียว ทีมมีหัวหน้าได้คนเดียว
        ถ้าหัวหน้าไม่มีสิทธิ์หรือออกจากบ้าน ระบบข้ามขั้นนี้ไปขั้นถัดไป หัวหน้าลาเองก็ข้ามขั้นหัวหน้าของตัวเอง
      </p>
      {(st.groups ?? []).map((g) => (
        <TeamEditor key={g.id} house={house} group={g} members={members} approvers={approvers} />
      ))}
      <TeamEditor key={`new${(st.groups ?? []).length}`} house={house} members={members} approvers={approvers} />
    </>
  );
}

export function LeaveForms(props: { house: HouseSession; members: Member[]; onClose: () => void }) {
  const { house, members, onClose } = props;
  const st = house.lv.value;
  const err = house.lvError.value;
  const [tab, setTab] = useState('form');
  useEffect(() => {
    house.send({ t: 'lv', action: { op: 'state' } });
    house.send({ t: 'lv', action: { op: 'read' } });
  }, [house]);
  useEffect(() => {
    if (err) toast(ERRORS[err.code] ?? 'ทำรายการนี้ไม่ได้', 3500);
  }, [err]);
  const tabs: [string, string][] = [
    ['form', 'ขอลา'],
    ['mine', 'คำขอของฉัน'],
  ];
  if (st?.can.approve) tabs.unshift(['inbox', st.inbox.length ? `รออนุมัติ ${st.inbox.length}` : 'รออนุมัติ']);
  if (st?.can.forms) tabs.push(['rules', 'กฎวันลา'], ['flow', 'ผู้อนุมัติ']);
  const cfg: LvCfg | undefined = st?.cfg;
  return (
    <Modal open onClose={onClose} icon="calendar" title="ลางาน" sheet>
      <div class="lv">
        {!st && <p class="lvempty">กำลังโหลด</p>}
        {st && (
          <>
            <div class="lvtabs" role="tablist">
              {tabs.map(([id, text]) => (
                <button type="button" role="tab" aria-selected={tab === id} key={id} onClick={() => setTab(id)}>
                  {text}
                </button>
              ))}
            </div>
            {!cfg?.on && tab !== 'rules' && tab !== 'flow' && (
              <p class="lvnote">บ้านนี้ยังไม่เปิดใช้ฟอร์มลา{st.can.forms ? ' เปิดได้ที่แท็บ กฎวันลา' : ' ให้ผู้ดูแลเปิดก่อน'}</p>
            )}
            {tab === 'form' && cfg?.on && <RequestForm house={house} st={st} goto={setTab} />}
            {tab === 'mine' && <Mine house={house} st={st} />}
            {tab === 'inbox' && <Inbox house={house} st={st} />}
            {tab === 'rules' && st.can.forms && <Rules house={house} st={st} />}
            {tab === 'flow' && st.can.forms && (
              <Flow
                house={house}
                st={st}
                members={members}
                roles={house.roleDefs.value}
                channels={house.channels.value}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
