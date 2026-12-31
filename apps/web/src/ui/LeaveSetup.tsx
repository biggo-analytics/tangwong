import {
  type Channel,
  LV_BACK_DAYS,
  LV_STEPS_MAX,
  LV_TYPES_MAX,
  type LvGroup,
  type LvPay,
  type LvState,
  type LvStep,
  type LvType,
  type Member,
  type RoleDef,
} from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { Icon } from './common';
import { Card2, Pick, Row, Stepper, Switch, useAct, WEEK } from './LeaveKit';
import { memberName, PAY_TEXT } from './LeaveParts';
import { SettingGroup } from './Push';

// The settings of leave, for people with "จัดการฟอร์ม" (ADR 0043, ADR 0056): the types and their rules, the approval
// steps, reminders and teams. The further pages are in `LeaveMore.tsx`.

type TypeDraft = Omit<LvType, 'id'> & { id?: number };

const MODE_TEXT: Record<LvType['mode'], string> = { approve: 'ต้องอนุมัติ', auto: 'ลาได้เลย' };
/** A new type before anybody has set it. */
const FRESH: TypeDraft = { name: '', days: 0, mode: 'approve', advance: 0, hourly: false, back: LV_BACK_DAYS };
/** Types to start from, each with where its days come from. The house can change everything in them. */
const READY: readonly (TypeDraft & { hint: string })[] = [
  {
    ...FRESH,
    name: 'ลาคลอดบุตร',
    days: 120,
    run: 120,
    pay: 'part',
    doc: 1,
    every: true,
    hint: 'กฎหมายให้ 120 วัน นายจ้างจ่ายไม่เกิน 60 วัน',
  },
  { ...FRESH, name: 'ลาช่วยคู่สมรสที่คลอดบุตร', days: 15, pay: 'full', doc: 1, hint: 'กฎหมายให้ 15 วัน ได้ค่าจ้าง' },
  { ...FRESH, name: 'ลาดูแลบุตรป่วยหลังคลอด', days: 15, pay: 'part', doc: 1, hint: 'กฎหมายให้ 15 วัน ได้ค่าจ้างครึ่งหนึ่ง' },
  { ...FRESH, name: 'ลารับราชการทหาร', days: 60, pay: 'full', doc: 1, every: true, hint: 'กฎหมายให้ค่าจ้างไม่เกิน 60 วัน' },
  { ...FRESH, name: 'ลาอุปสมบท', days: 15, advance: 30, pay: 'full', hint: '15 วัน ยื่นก่อน 30 วัน' },
  { ...FRESH, name: 'ลาไม่รับค่าจ้าง', days: 30, advance: 7, pay: 'none', hint: '30 วัน ยื่นก่อน 7 วัน' },
];

/** "จ–ศ" when the days are in a row, else each of them. */
export function weekText(week: readonly number[]) {
  // a week of work is read from Monday on
  const list = [1, 2, 3, 4, 5, 6, 0].filter((d) => week.includes(d));
  if (list.length === 7) return 'ทุกวัน';
  const row = list.every((d, i) => i === 0 || (d || 7) === (list[i - 1] ?? 0) + 1);
  return row && list.length > 2
    ? `${WEEK[list[0]!]}–${WEEK[list[list.length - 1]!]}`
    : list.map((d) => WEEK[d]).join(' ');
}

export function Rules({ house, st, go }: { house: HouseSession; st: LvState; go: (page: string) => void }) {
  const [on, setOn] = useState(st.cfg.on);
  const [types, setTypes] = useState<TypeDraft[]>(st.cfg.types);
  // which type is unfolded, and whether the hourly list is
  const [open, setOpen] = useState<number | null>(null);
  const [hourly, setHourly] = useState(false);
  const { busy, act } = useAct(house);
  const edit = (i: number, patch: Partial<TypeDraft>) =>
    setTypes(types.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const all = (mode: LvType['mode']) => setTypes(types.map((x) => ({ ...x, mode })));
  const add = (type: TypeDraft) => {
    setTypes([...types, type]);
    setOpen(types.length);
  };
  const save = () =>
    act(
      { op: 'cfg', on, types: types.filter((x) => x.name.trim()), steps: st.cfg.steps, room: st.cfg.room },
      'บันทึกกฎวันลาแล้ว',
    );
  const same = (mode: LvType['mode']) => types.length > 0 && types.every((x) => x.mode === mode);
  const hourlyNames = types
    .filter((x) => x.hourly)
    .map((x) => x.name)
    .join(', ');
  const ready = READY.filter((r) => !types.some((x) => x.name.trim() === r.name));
  return (
    <>
      <SettingGroup title="ฟอร์มลา">
        <Switch label="เปิดใช้ฟอร์มลาในบ้านนี้" hint="ทุกคนในบ้านขอลาได้เมื่อเปิด" on={on} onChange={setOn} />
      </SettingGroup>
      <p class="lvnote">แต่ละประเภทเลือกได้ว่า ต้องอนุมัติ หรือ ลาได้เลย (ไม่ต้องรอ แค่แจ้งให้รู้)</p>
      <div class="lvseg">
        {(['approve', 'auto'] as const).map((m) => (
          <button type="button" key={m} aria-pressed={same(m)} onClick={() => all(m)}>
            {m === 'approve' ? 'ทุกประเภทต้องอนุมัติ' : 'ทุกประเภทลาได้เลย'}
          </button>
        ))}
      </div>
      <div class="nscard lvtable">
        <div class="lvtr lvth" aria-hidden="true">
          <span>ประเภท</span>
          <span>วัน/ปี</span>
          <span>การอนุมัติ</span>
        </div>
        {types.map((x, i) => (
          <div key={x.id ?? `n${i}`} class="lvtype">
            <button
              type="button"
              class="lvtr lvhit"
              aria-expanded={open === i}
              aria-label={`${x.name || 'ประเภทใหม่'} แก้รายละเอียด`}
              onClick={() => setOpen(open === i ? null : i)}
            >
              <span>{x.name || 'ประเภทใหม่'}</span>
              <span>{x.days}</span>
              <span>
                {MODE_TEXT[x.mode]}
                <i class={open === i ? 'lvchev open' : 'lvchev'}>
                  <Icon name="chev" />
                </i>
              </span>
            </button>
            {open === i && (
              <TypeRules
                type={x}
                onChange={(patch) => edit(i, patch)}
                onDelete={() => {
                  setTypes(types.filter((_, k) => k !== i));
                  setOpen(null);
                }}
              />
            )}
          </div>
        ))}
      </div>
      {types.length < LV_TYPES_MAX && (
        <div class="lvacts">
          <button type="button" class="btn" onClick={() => add(FRESH)}>
            <Icon name="plus" /> เพิ่มประเภทการลา
          </button>
          {ready.length > 0 && (
            <div class="lvready">
              <Pick
                label="เลือกประเภทสำเร็จรูป"
                value="ประเภทสำเร็จรูป"
                foot="ตามกฎหมายคุ้มครองแรงงานที่ใช้ตั้งแต่ 7 ธ.ค. 2568 แก้ได้ทุกช่องก่อนบันทึก"
                items={ready.map((r) => ({ id: r.name, text: r.name, hint: r.hint, on: false }))}
                onPick={(name) => {
                  const found = READY.find((r) => r.name === name);
                  if (!found) return;
                  const { hint: _hint, ...type } = found;
                  add(type);
                }}
              />
            </div>
          )}
        </div>
      )}
      <p class="lvnote">
        ค่าเริ่มต้นตามกฎหมายแรงงาน: ป่วย 30 วันที่ได้ค่าจ้าง · กิจอย่างน้อย 3 วัน · พักร้อนอย่างน้อย 6 วันเมื่อทำงานครบ 1 ปี
      </p>
      <div class="nscard lvmenu">
        <button type="button" class="lvtr lvhit" aria-expanded={hourly} onClick={() => setHourly(!hourly)}>
          <span>ลาเป็นชั่วโมงได้: {hourlyNames || 'ไม่มี'} · 1 วัน = 8 ชม.</span>
          <i class={hourly ? 'lvchev open' : 'lvchev'}>
            <Icon name="chev" />
          </i>
        </button>
        {hourly &&
          types.map((x, i) => (
            <Switch
              key={x.id ?? `h${i}`}
              label={x.name || 'ประเภทใหม่'}
              hint={x.hourly ? 'ลาเป็นชั่วโมงได้' : 'ลาเป็นวันเท่านั้น'}
              on={x.hourly}
              onChange={(v) => edit(i, { hourly: v })}
            />
          ))}
      </div>
      <button type="button" class="btn primary lvsend" disabled={busy} onClick={save}>
        {busy ? 'กำลังบันทึก…' : 'บันทึกกฎวันลา'}
      </button>
      <div class="nscard lvmenu">
        {(
          [
            ['week', 'วันทำงานของบ้าน', weekText(st.cfg.week ?? [1, 2, 3, 4, 5]), 'clock'],
            ['hol', 'วันหยุดบริษัท', `${st.holidays?.length ?? 0} วัน`, 'moon'],
            ['year', 'ปีเริ่มนับ', st.cfg.yearStart === '10-01' ? '1 ตุลาคม' : '1 มกราคม', 'calendar'],
            ['adj', 'ปรับวันลารายคน', 'เพิ่มหรือลดวันลาของคนใดคนหนึ่ง', 'friends'],
            ...(st.can.all ? [['csv', 'ส่งออก CSV', 'ประวัติการลา ไม่มีเหตุผล', 'down'] as const] : []),
          ] as const
        ).map(([id, t, h, ic]) => (
          <button type="button" key={id} class="lvopt" onClick={() => go(id)}>
            <Icon name={ic} />
            <span class="lvl">
              <b>{t}</b>
              <small>{h}</small>
            </span>
            <Icon name="chev" />
          </button>
        ))}
      </div>
    </>
  );
}

/** The rules of one type. */
function TypeRules(props: { type: TypeDraft; onChange: (patch: Partial<TypeDraft>) => void; onDelete: () => void }) {
  const { type: x, onChange } = props;
  const none = (n: number, text: (n: number) => string, no: string) => (n ? text(n) : no);
  return (
    <div class="lvdetail">
      <Row label="ชื่อประเภท">
        <input
          class="lvtxt"
          aria-label="ชื่อประเภท"
          value={x.name}
          maxLength={30}
          onInput={(e) => onChange({ name: (e.target as HTMLInputElement).value })}
        />
      </Row>
      <Row label="วันต่อปี">
        <Stepper label="วันต่อปี" value={x.days} max={366} onChange={(n) => onChange({ days: n })} />
      </Row>
      <Row label="ค่าจ้าง" hint="บอกให้คนลารู้ ระบบไม่คำนวณเงิน">
        <Pick
          label="ค่าจ้าง"
          value={x.pay ? PAY_TEXT[x.pay] : 'ไม่ระบุ'}
          items={(Object.keys(PAY_TEXT) as LvPay[]).map((p) => ({ id: p, text: PAY_TEXT[p], on: p === x.pay }))}
          onPick={(p) => onChange({ pay: p as LvPay })}
        />
      </Row>
      <Switch
        label="ต้องอนุมัติ"
        hint={x.mode === 'approve' ? 'รอผู้อนุมัติ' : 'ลาได้เลย แจ้งหัวหน้าเท่านั้น'}
        on={x.mode === 'approve'}
        onChange={(v) => onChange({ mode: v ? 'approve' : 'auto' })}
      />
      <Row label="ต้องยื่นก่อนวันลา" hint="ยื่นช้ากว่านี้ระบบไม่รับ">
        <Stepper
          label="วันที่ต้องยื่นก่อนวันลา"
          value={x.advance}
          max={60}
          show={(n) => none(n, (n) => `อย่างน้อย ${n} วัน`, 'ยื่นวันไหนก็ได้')}
          onChange={(n) => onChange({ advance: n })}
        />
      </Row>
      <Row label="ยื่นย้อนหลัง" hint="เช่น กลับจากป่วยแล้วมายื่น">
        <Stepper
          label="วันที่ยื่นย้อนหลังได้"
          value={x.back ?? LV_BACK_DAYS}
          max={366}
          show={(n) => none(n, (n) => `ไม่เกิน ${n} วัน`, 'ไม่ได้')}
          onChange={(n) => onChange({ back: n })}
        />
      </Row>
      <Row label="ลาต่อครั้ง">
        <Stepper
          label="วันที่ลาได้ต่อครั้ง"
          value={x.run ?? 0}
          max={366}
          show={(n) => none(n, (n) => `ไม่เกิน ${n} วัน`, 'ไม่จำกัด')}
          onChange={(n) => onChange({ run: n })}
        />
      </Row>
      <Row label="ขอเอกสาร" hint="เช่น ใบรับรองแพทย์">
        <Stepper
          label="วันที่เริ่มขอเอกสาร"
          value={x.doc ?? 0}
          max={366}
          show={(n) => none(n, (n) => (n === 1 ? 'ทุกครั้ง' : `ตั้งแต่ ${n} วัน`), 'ไม่ขอ')}
          onChange={(n) => onChange({ doc: n })}
        />
      </Row>
      <Switch
        label="ลาเป็นชั่วโมงได้"
        hint="1 วัน = 8 ชม. ไม่นับพักเที่ยง 12–13 น."
        on={x.hourly}
        onChange={(v) => onChange({ hourly: v })}
      />
      <Switch
        label="นับทุกวันรวมวันหยุด"
        hint="เช่น ลาคลอด ปิดไว้จะนับเฉพาะวันทำงาน"
        on={!!x.every}
        onChange={(v) => onChange({ every: v })}
      />
      <button type="button" class="lvdel" onClick={props.onDelete}>
        <Icon name="trash" /> ลบประเภทนี้
      </button>
    </div>
  );
}

const STEP_KINDS: [LvStep['kind'], string][] = [
  ['lead', 'หัวหน้าของคนขอ'],
  ['role', 'บทบาท'],
  ['member', 'คนที่ระบุ'],
  ['owner', 'เจ้าของบ้าน'],
];
const STEP_HINT: Record<LvStep['kind'], string> = {
  lead: 'หัวหน้าทีมของคนที่ขอลา (ไม่มีหัวหน้าก็ข้ามขั้นนี้)',
  role: 'ทุกคนในบทบาท ใครอนุมัติก็ได้',
  member: 'เลือกเป็นรายชื่อ',
  owner: 'เจ้าของบ้านตอนนี้',
};
const NEED_PERM = 'แสดงเฉพาะคนที่มีสิทธิ์ “อนุมัติการลา” ให้สิทธิ์ได้ที่ สมาชิกและสิทธิ์';

function TeamEditor(props: { house: HouseSession; group?: LvGroup; members: Member[]; approvers: Member[] }) {
  const { house, group, members, approvers } = props;
  const [name, setName] = useState(group?.name ?? '');
  const [heads, setHeads] = useState<string[]>(group?.heads ?? (group?.head ? [group.head] : []));
  const [people, setPeople] = useState<string[]>(group?.members ?? []);
  const { busy, act } = useAct(house);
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
          value={heads.length ? heads.map((uid) => memberName(members, uid)).join(', ') : 'ไม่มี'}
          multi
          search
          empty="ยังไม่มีใครที่มีสิทธิ์ อนุมัติการลา"
          foot={`${NEED_PERM} มีหัวหน้าได้หลายคน คนใดคนหนึ่งอนุมัติก็ผ่านขั้นนี้`}
          items={approvers.map((m) => ({ id: m.uid, text: m.name, on: heads.includes(m.uid) }))}
          onPick={(id) => setHeads(heads.includes(id) ? heads.filter((x) => x !== id) : [...heads, id])}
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
          disabled={!name.trim() || busy}
          onClick={() =>
            act(
              {
                op: 'group',
                ...(group ? { id: group.id } : {}),
                name: name.trim(),
                head: heads[0] ?? null,
                heads,
                members: people,
              },
              group ? 'บันทึกทีมแล้ว' : 'เพิ่มทีมแล้ว',
              group
                ? undefined
                : () => {
                    setName('');
                    setHeads([]);
                    setPeople([]);
                  },
            )
          }
        >
          {busy ? 'กำลังบันทึก…' : group ? 'บันทึกทีม' : 'เพิ่มทีม'}
        </button>
        {group && (
          <button
            type="button"
            class="btn lvsmall"
            disabled={busy}
            onClick={() => act({ op: 'group.del', id: group.id }, 'ลบทีมแล้ว')}
          >
            ลบทีม
          </button>
        )}
      </div>
    </Card2>
  );
}

export function Flow(props: {
  house: HouseSession;
  st: LvState;
  members: Member[];
  roles: RoleDef[];
  channels: Channel[];
}) {
  const { house, st, members, roles, channels } = props;
  const [steps, setSteps] = useState<LvStep[]>(st.cfg.steps);
  const [room, setRoom] = useState<number | null>(st.cfg.room);
  const [remind, setRemind] = useState(st.cfg.remind ?? 1);
  const [rise, setRise] = useState(st.cfg.rise ?? 0);
  const { busy, act } = useAct(house);
  const approvers = members.filter((m) => m.role === 'owner' || house.permsOf(m.uid).has('leave.approve'));
  const approverRoles = roles.filter((r) => r.perms.includes('leave.approve'));
  const setStep = (i: number, s: LvStep) => setSteps(steps.map((x, k) => (k === i ? s : x)));
  const rooms = channels.filter((c) => !c.group);
  const save = () => act({ op: 'cfg', on: st.cfg.on, types: st.cfg.types, steps, room, remind, rise }, 'บันทึกผู้อนุมัติแล้ว');
  return (
    <>
      <p class="lvnote">ตัวอย่าง: ขั้น 1 หัวหน้าทีมอนุมัติ แล้วขั้น 2 เจ้าของบ้านอนุมัติ</p>
      <p class="lvnote">คำขอผ่านทีละขั้น ขั้นละหนึ่งคนอนุมัติก็พอ ขั้นที่ไม่มีใครเลยจะถูกข้าม ถ้าไม่เหลือขั้นเลย เจ้าของบ้านอนุมัติ</p>
      <Card2 title="สายอนุมัติ">
        {steps.map((s, i) => (
          <div key={`${i}-${s.kind}`} class="lvstepgrp">
            <div class="lvstepn">
              <span class="lvn">{i + 1}</span>
              <span class="lvl">
                <b>{STEP_KINDS.find((k) => k[0] === s.kind)?.[1] ?? ''}</b>
                <small>{STEP_HINT[s.kind]}</small>
              </span>
              <Pick
                label={`ขั้นที่ ${i + 1}`}
                value="เปลี่ยน"
                items={STEP_KINDS.map(([id, text]) => ({ id, text, hint: STEP_HINT[id], on: id === s.kind }))}
                onPick={(id) => setStep(i, { kind: id as LvStep['kind'] })}
              />
            </div>
            {s.kind === 'role' && (
              <Row label="บทบาท">
                <Pick
                  label="บทบาท"
                  value={roles.find((r) => r.id === s.ref)?.name ?? 'เลือกบทบาท'}
                  empty="ยังไม่มีบทบาทที่มีสิทธิ์ อนุมัติการลา"
                  foot="แสดงเฉพาะบทบาทที่มีสิทธิ์ “อนุมัติการลา” ให้สิทธิ์ได้ที่ สมาชิกและสิทธิ์"
                  items={approverRoles.map((r) => ({ id: r.id, text: r.name, on: r.id === s.ref }))}
                  onPick={(id) => setStep(i, { kind: 'role', ref: id })}
                />
              </Row>
            )}
            {s.kind === 'member' && (
              <Row label="คนที่ระบุ">
                <Pick
                  label="คนที่ระบุ"
                  value={s.ref ? memberName(members, s.ref) : 'เลือกคน'}
                  search
                  empty="ยังไม่มีใครที่มีสิทธิ์ อนุมัติการลา"
                  foot={NEED_PERM}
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
      <Card2 title="เมื่อคำขอค้าง">
        <Row label="เตือนผู้อนุมัติ" hint="ตอน 9 โมงเช้าของวันทำงาน แจ้งที่กระดิ่ง มือถือ และอีเมล">
          <Stepper
            label="วันที่รอก่อนเตือน"
            value={remind}
            max={30}
            show={(n) => (n ? `ทุก ${n} วันทำงาน` : 'ไม่เตือน')}
            onChange={setRemind}
          />
        </Row>
        <Row label="ให้เจ้าของบ้านช่วยตอบ" hint="เมื่อยังไม่มีใครตอบภายในเวลานี้">
          <Stepper
            label="วันที่รอก่อนแจ้งเจ้าของบ้าน"
            value={rise}
            max={30}
            show={(n) => (n ? `หลัง ${n} วันทำงาน` : 'ไม่ต้อง')}
            onChange={setRise}
          />
        </Row>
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
      <p class="lvnote">ผู้ที่สร้างและแก้ฟอร์มได้ คือบทบาทที่มีสิทธิ์ “จัดการฟอร์ม”</p>
      <p class="lvnote">การ์ดบอกชื่อ ประเภท วัน และสถานะ ไม่บอกเหตุผล คนที่อ่านห้องนั้นจะรู้ว่าใครลา ถ้าไม่อยากให้ทุกคนรู้ ใช้ห้องส่วนตัว</p>
      <button type="button" class="btn primary lvsend" disabled={busy} onClick={save}>
        {busy ? 'กำลังบันทึก…' : 'บันทึกผู้อนุมัติ'}
      </button>
      <h6>ทีมและหัวหน้าทีม</h6>
      <p class="lvnote">
        หัวหน้าทีมเห็นและอนุมัติคำขอของคนในทีมตัวเอง หัวหน้าต้องมีสิทธิ์ อนุมัติการลา คนหนึ่งอยู่ได้ทีมเดียว ทีมมีหัวหน้าได้หลายคน คนใดคนหนึ่งอนุมัติก็ผ่านขั้นนี้
        ถ้าหัวหน้าคนไหนไม่มีสิทธิ์หรือออกจากบ้านก็ตัดออก ไม่เหลือเลยก็ข้ามขั้นนี้ หัวหน้าลาเองจะส่งให้หัวหน้าคนอื่นในทีม ถ้าไม่มีคนอื่นก็ข้ามขั้นนี้
      </p>
      {(st.groups ?? []).map((g) => (
        <TeamEditor key={g.id} house={house} group={g} members={members} approvers={approvers} />
      ))}
      <TeamEditor key={`new${(st.groups ?? []).length}`} house={house} members={members} approvers={approvers} />
    </>
  );
}
