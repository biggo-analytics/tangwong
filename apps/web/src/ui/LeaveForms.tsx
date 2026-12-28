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
import { clock } from '../lib/util';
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

/** Opens upward when there is too little room under the button and more above it. */
function useUp(open: boolean, box: { current: HTMLElement | null }) {
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (!open || !box.current) return;
    const r = box.current.getBoundingClientRect();
    setUp(window.innerHeight - r.bottom < 330 && r.top > window.innerHeight - r.bottom);
  }, [open, box]);
  return up;
}

/** A row that opens a popover list under it (not a native select). `search` adds a find box; `multi` keeps it open. */
function Pick(props: {
  label: string;
  value: string;
  items: { id: string; text: string; hint?: string; on: boolean }[];
  onPick: (id: string) => void;
  empty?: string;
  up?: boolean;
  multi?: boolean;
  search?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  const flip = useUp(open, box);
  const shown = props.items.filter((i) => i.text.includes(q));
  return (
    <div class="lvpick" ref={box}>
      <button
        type="button"
        class="lvdd"
        aria-label={props.label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setQ('');
        }}
      >
        <b>{props.value}</b>
        <Icon name="down" />
      </button>
      {open && (
        <div class={props.up || flip ? 'lvpop up' : 'lvpop'}>
          {props.search && (
            <input
              class="lvfind"
              aria-label={`ค้นหา ${props.label}`}
              placeholder="ค้นหา"
              value={q}
              onInput={(e) => setQ((e.target as HTMLInputElement).value)}
            />
          )}
          <div role="listbox" aria-label={props.label} aria-multiselectable={props.multi || undefined}>
            {!shown.length && <p class="muted">{props.empty ?? 'ไม่มีรายการ'}</p>}
            {shown.map((i) => (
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
        </div>
      )}
    </div>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const WEEK = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
const dayText = (d: string) => `${day(d)} ${Number(d.slice(0, 4)) + 543}`;

/** A date row: opens a month grid (the app has no other date picker; the browser's own is not used). */
function DatePick(props: { label: string; value: string; onPick: (d: string) => void; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const [yr, setYr] = useState(Number(props.value.slice(0, 4)));
  const [mo, setMo] = useState(Number(props.value.slice(5, 7)) - 1);
  const box = useRef<HTMLDivElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  const flip = useUp(open, box);
  const lead = new Date(Date.UTC(yr, mo, 1)).getUTCDay();
  const count = new Date(Date.UTC(yr, mo + 1, 0)).getUTCDate();
  const move = (by: number) => {
    const d = new Date(Date.UTC(yr, mo + by, 1));
    setYr(d.getUTCFullYear());
    setMo(d.getUTCMonth());
  };
  return (
    <div class="lvpick" ref={box}>
      <button
        type="button"
        class="lvdd"
        aria-label={props.label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setYr(Number(props.value.slice(0, 4)));
          setMo(Number(props.value.slice(5, 7)) - 1);
          setOpen(!open);
        }}
      >
        <b>{dayText(props.value)}</b>
        <Icon name="calendar" />
      </button>
      {open && (
        <div
          class={props.up || flip ? 'lvpop lvcal up' : 'lvpop lvcal'}
          role="dialog"
          aria-label={`เลือก${props.label}`}
        >
          <div class="lvcalh">
            <button type="button" class="lvx" aria-label="เดือนก่อน" onClick={() => move(-1)}>
              <Icon name="back" />
            </button>
            <b>
              {MONTHS[mo]} {yr + 543}
            </b>
            <button type="button" class="lvx" aria-label="เดือนถัดไป" onClick={() => move(1)}>
              <Icon name="chev" />
            </button>
          </div>
          <div class="lvgridc">
            {WEEK.map((w) => (
              <i key={w}>{w}</i>
            ))}
            {Array.from({ length: lead }, (_, k) => (
              <span key={`b${k}`} />
            ))}
            {Array.from({ length: count }, (_, k) => {
              const iso = `${yr}-${pad(mo + 1)}-${pad(k + 1)}`;
              const wk = (lead + k) % 7 === 0 || (lead + k) % 7 === 6;
              return (
                <button
                  type="button"
                  key={iso}
                  class={`${iso === props.value ? 'on' : ''}${wk ? ' wk' : ''}`}
                  aria-pressed={iso === props.value}
                  aria-label={dayText(iso)}
                  onClick={() => {
                    props.onPick(iso);
                    setOpen(false);
                  }}
                >
                  {k + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

const SLOTS = Array.from({ length: 21 }, (_, k) => `${pad(8 + Math.floor(k / 2))}:${k % 2 ? '30' : '00'}`);

/** One row of a settings card: a label, an optional line under it, and the value at the end. */
function Row(props: { label: string; hint?: string; children: ComponentChildren }) {
  return (
    <div class="lvrow">
      <span class="lvl">
        <b>{props.label}</b>
        {props.hint && <small>{props.hint}</small>}
      </span>
      <div class="lvv">{props.children}</div>
    </div>
  );
}

function Stepper(props: { label: string; value: number; max: number; onChange: (n: number) => void }) {
  return (
    <div class="lvstep2">
      <button
        type="button"
        aria-label={`ลด${props.label}`}
        disabled={props.value <= 0}
        onClick={() => props.onChange(props.value - 1)}
      >
        −
      </button>
      <output>{props.value}</output>
      <button
        type="button"
        aria-label={`เพิ่ม${props.label}`}
        disabled={props.value >= props.max}
        onClick={() => props.onChange(props.value + 1)}
      >
        +
      </button>
    </div>
  );
}

function Card2(props: { title?: string; children: ComponentChildren }) {
  return (
    <section class="nsgrp">
      {props.title && <h6>{props.title}</h6>}
      <div class="nscard">{props.children}</div>
    </section>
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
  const slots = SLOTS.map((x) => ({ id: x, text: x }));
  return (
    <>
      <Card2 title={`วันลาที่เหลือปี ${year + 543}`}>
        <Balance st={st} year={year} />
      </Card2>
      <Card2 title="รายละเอียด">
        <Row label="ประเภท">
          <Pick
            label="ประเภทการลา"
            value={`${t.name}${t.mode === 'auto' ? ' (ลาได้เลย)' : ''}`}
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
        </Row>
        <Row label={hours ? 'วันที่' : 'เริ่ม'}>
          <DatePick
            label={hours ? 'วันที่' : 'วันเริ่ม'}
            value={from}
            onPick={(v) => {
              setFrom(v);
              if (to < v) setTo(v);
            }}
          />
        </Row>
        {!hours && (
          <Row label="ถึง">
            <DatePick label="วันสุดท้าย" value={to} onPick={(v) => setTo([v, from].sort().pop() as string)} />
          </Row>
        )}
        <Row label="ช่วงเวลา">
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
        </Row>
        {hours && (
          <>
            <Row label="ตั้งแต่">
              <Pick
                label="ตั้งแต่เวลา"
                value={`${t1} น.`}
                items={slots.map((x) => ({ ...x, on: x.id === t1 }))}
                onPick={setT1}
              />
            </Row>
            <Row label="ถึงเวลา">
              <Pick
                label="ถึงเวลา"
                value={`${t2} น.`}
                items={slots.map((x) => ({ ...x, on: x.id === t2 }))}
                onPick={setT2}
              />
            </Row>
          </>
        )}
        <Row label="เหตุผล">
          <input
            class="lvtxt"
            aria-label="เหตุผล"
            value={why}
            maxLength={300}
            placeholder="เช่น กลับบ้านต่างจังหวัด"
            onInput={(e) => setWhy((e.target as HTMLInputElement).value)}
          />
        </Row>
      </Card2>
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
                  class="lvfind"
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
        <Card2 key={x.id ?? `n${i}`} title={x.name || 'ประเภทใหม่'}>
          <Row label="ชื่อประเภท">
            <input
              class="lvtxt"
              aria-label="ชื่อประเภท"
              value={x.name}
              maxLength={30}
              onInput={(e) => edit(i, { name: (e.target as HTMLInputElement).value })}
            />
          </Row>
          <Row label="วันต่อปี">
            <Stepper label="วันต่อปี" value={x.days} max={366} onChange={(n) => edit(i, { days: n })} />
          </Row>
          <Row label="ขอล่วงหน้า (วัน)">
            <Stepper label="ขอล่วงหน้า" value={x.advance} max={60} onChange={(n) => edit(i, { advance: n })} />
          </Row>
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
        </Card2>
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
    <Card2 title={group ? group.name : 'ทีมใหม่'}>
      <Row label="ชื่อทีม">
        <input
          class="lvtxt"
          aria-label="ชื่อทีม"
          value={name}
          maxLength={30}
          placeholder="เช่น ดีไซน์ พัฒนา"
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
        />
      </Row>
      <Row label="หัวหน้าทีม">
        <Pick
          label="หัวหน้าทีม"
          value={head ? who(head) : 'ไม่มี'}
          search
          empty="ยังไม่มีใครที่มีสิทธิ์ อนุมัติการลา"
          items={[
            { id: '', text: 'ไม่มี', on: head === null },
            ...approvers.map((m) => ({ id: m.uid, text: m.name, on: m.uid === head })),
          ]}
          onPick={(id) => setHead(id || null)}
        />
      </Row>
      <Row label="คนในทีม">
        <Pick
          label="คนในทีม"
          value={people.length ? `${people.length} คน` : 'ยังไม่มี'}
          multi
          search
          items={members.map((m) => ({ id: m.uid, text: m.name, on: people.includes(m.uid) }))}
          onPick={(id) => setPeople(people.includes(id) ? people.filter((x) => x !== id) : [...people, id])}
        />
      </Row>
      <div class="lvacts lvpad">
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
    </Card2>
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
      <Card2 title="สายอนุมัติ">
        {steps.map((s, i) => (
          <div key={`${i}-${s.kind}`} class="lvstepgrp">
            <Row label={`ขั้นที่ ${i + 1}`}>
              <Pick
                label={`ขั้นที่ ${i + 1}`}
                value={STEP_KINDS.find((k) => k[0] === s.kind)?.[1] ?? ''}
                items={STEP_KINDS.map(([id, text]) => ({ id, text, on: id === s.kind }))}
                onPick={(id) => setStep(i, { kind: id as LvStep['kind'] })}
              />
            </Row>
            {s.kind === 'role' && (
              <Row label="บทบาท">
                <Pick
                  label="บทบาท"
                  value={roles.find((r) => r.id === s.ref)?.name ?? 'เลือกบทบาท'}
                  empty="ยังไม่มีบทบาทที่มีสิทธิ์ อนุมัติการลา"
                  items={approverRoles.map((r) => ({ id: r.id, text: r.name, on: r.id === s.ref }))}
                  onPick={(id) => setStep(i, { kind: 'role', ref: id })}
                />
              </Row>
            )}
            {s.kind === 'member' && (
              <Row label="คนที่ระบุ">
                <Pick
                  label="คนที่ระบุ"
                  value={s.ref ? name(s.ref) : 'เลือกคน'}
                  search
                  empty="ยังไม่มีใครที่มีสิทธิ์ อนุมัติการลา"
                  items={approvers.map((m) => ({ id: m.uid, text: m.name, on: m.uid === s.ref }))}
                  onPick={(id) => setStep(i, { kind: 'member', ref: id })}
                />
              </Row>
            )}
            <button type="button" class="lvdel" onClick={() => setSteps(steps.filter((_, k) => k !== i))}>
              <Icon name="trash" /> เอาขั้นที่ {i + 1} ออก
            </button>
          </div>
        ))}
        {steps.length < LV_STEPS_MAX && (
          <button type="button" class="lvdel add" onClick={() => setSteps([...steps, { kind: 'lead' }])}>
            <Icon name="plus" /> เพิ่มขั้น
          </button>
        )}
      </Card2>
      <Card2 title="ลงการ์ดคำขอที่ห้อง">
        <Row label="ห้อง">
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
        </Row>
      </Card2>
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

/** The card a leave request leaves in its chat room: the house speaking, with no avatar and no reason. */
export function LeaveCardRow(props: { at: number; text: string; status: LvReq['status'] }) {
  return (
    <li class={`lvroomcard ${props.status}`}>
      <header>
        <b>ลางาน</b>
        <time>{clock(props.at)}</time>
      </header>
      <p>{props.text}</p>
    </li>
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
            <div class="tabs lvtabs" role="tablist" aria-label="ลางาน">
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
