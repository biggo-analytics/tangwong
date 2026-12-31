import {
  LV_FILE_TYPES,
  LV_FILES_MAX,
  type LvFile,
  type LvPay,
  type LvReq,
  type LvRoute,
  type LvState,
  type LvStep,
  type Member,
} from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { ApiError, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { addLeaveFile, leaveFileUrl } from '../lib/leave-files';
import { toast } from '../lib/store';
import { Icon } from './common';
import { day, length, range, WEEK } from './LeaveKit';

// What the pages of the leave window say and show in the same way (ADR 0056): states, names, cards and documents.

export const ERRORS: Record<string, string> = {
  lv_off: 'บ้านนี้ยังไม่เปิดใช้ฟอร์มลา',
  lv_forbidden: 'คุณไม่มีสิทธิ์ทำสิ่งนี้',
  lv_type: 'ประเภทการลาไม่ถูกต้อง หรือชื่อซ้ำกัน',
  lv_range: 'ช่วงวันที่หรือเวลาไม่ถูกต้อง',
  lv_noworkday: 'ช่วงนี้ไม่มีวันทำงาน',
  lv_hourly: 'ประเภทนี้ลาเป็นชั่วโมงไม่ได้',
  lv_advance: 'ยื่นไม่ทัน ประเภทนี้ต้องยื่นก่อนวันลาตามที่กำหนด',
  lv_past: 'ยื่นย้อนหลังนานกว่าที่กำหนด',
  lv_far: 'ขอลาล่วงหน้าได้ถึงสิ้นปีหน้าเท่านั้น',
  lv_long: 'ลานานกว่าที่ประเภทนี้ให้ต่อครั้ง',
  lv_balance: 'วันลาไม่พอ',
  lv_limit: 'ครบจำนวนสูงสุดแล้ว',
  lv_clash: 'มีวันลาในช่วงนี้อยู่แล้ว',
  lv_cover: 'เลือกคนดูแลงานแทนใหม่',
  lv_files: 'แนบเอกสารไม่ได้ ตรวจจำนวนไฟล์แล้วลองใหม่',
  lv_full: 'ที่เก็บเอกสารของบ้านเต็มแล้ว',
  lv_filetype: 'แนบได้เฉพาะรูป JPG, PNG, WebP หรือไฟล์ PDF',
  lv_gone: 'คำขอนี้เปลี่ยนไปแล้ว หรือคุณเปิดดูไม่ได้',
  lv_soon: 'เตือนได้วันละครั้ง ลองใหม่พรุ่งนี้',
  lv_sub: 'เลือกคนที่มีสิทธิ์ “อนุมัติการลา”',
  lv_step: 'ขั้นอนุมัติต้องเป็นบทบาทหรือคนที่มีสิทธิ์ “อนุมัติการลา”',
  lv_head: 'หัวหน้าทีมต้องมีสิทธิ์ “อนุมัติการลา”',
  lv_room: 'เลือกห้องแชทที่ใช้ได้',
  lv_bad: 'ข้อมูลไม่ถูกต้อง',
};

export const PAY_TEXT: Record<LvPay, string> = {
  full: 'ได้ค่าจ้าง',
  part: 'ได้ค่าจ้างบางส่วน',
  none: 'ไม่ได้ค่าจ้าง',
};
export const KIND_TAG: Record<LvStep['kind'], string> = {
  lead: 'หัวหน้าทีม',
  role: 'ตามบทบาท',
  member: '',
  owner: 'เจ้าของบ้าน',
};
export const memberName = (members: Member[], uid: string) => members.find((m) => m.uid === uid)?.name ?? 'อดีตสมาชิก';
/** "ตุ่น หรือ ฟ้า (หัวหน้าทีม)": the people of one step. */
export function stepText(step: LvRoute, members: Member[]) {
  const names = step.uids
    .slice(0, 3)
    .map((uid) => memberName(members, uid))
    .join(' หรือ ');
  const more = step.uids.length > 3 ? ` และอีก ${step.uids.length - 3} คน` : '';
  const tag = KIND_TAG[step.kind];
  return `${names}${more}${tag ? ` (${tag})` : ''}`;
}

/** Type 0 is leave whose kind this person is not told. */
export const typeName = (st: LvState, id: number) =>
  id ? (st.cfg.types.find((t) => t.id === id)?.name ?? 'ประเภทที่ลบแล้ว') : 'ลา';

/** The day in Thailand of a moment: "2027-01-18". */
export const thaiDay = (at: number) => new Date(at + 25_200_000).toISOString().slice(0, 10);
/** A moment in Thai time, as the house's days are: "1 ม.ค. 09:12 น.". */
export function stamp(at: number) {
  return `${day(thaiDay(at))} ${new Date(at + 25_200_000).toISOString().slice(11, 16)} น.`;
}
/** The dates of a request, with the part of the day, and with the year where one request stands alone. */
export function when(r: Pick<LvReq, 'from' | 'to' | 'part' | 't1' | 't2'>, year = false) {
  const dates = `${range(r.from, r.to)}${year ? ` ${Number(r.to.slice(0, 4)) + 543}` : ''}`;
  const half = { full: '', am: 'ครึ่งวันเช้า', pm: 'ครึ่งวันบ่าย', hours: `${r.t1}–${r.t2} น.` }[r.part];
  if (!half) return dates;
  if (r.from === r.to) return `${dates} ${half}`;
  return `${dates} (${r.part === 'pm' ? 'วันแรก' : 'วันสุดท้าย'}${half})`;
}
/** "จ. 18 ม.ค." */
export const dayName = (d: string) => `${WEEK[new Date(d).getUTCDay()]}. ${day(d)}`;

/** Where a request stands: its colour and its word. */
export function standing(r: LvReq): [tone: string, text: string] {
  if (r.back) return ['ask', 'ต้องแก้ไข'];
  if (r.undo) return ['ask', 'รอยกเลิก'];
  if (r.status === 'wait') return ['wait', 'รออนุมัติ'];
  if (r.status === 'ok') return ['ok', r.auto ? 'แจ้งลาแล้ว' : 'อนุมัติแล้ว'];
  return [r.status, r.status === 'no' ? 'ไม่อนุมัติ' : 'ยกเลิกแล้ว'];
}
export function Pill({ r }: { r: LvReq }) {
  const [tone, text] = standing(r);
  return <span class={`lvpill ${tone}`}>{text}</span>;
}

/** One request in a list: its title opens it, and the buttons under it answer it at once. */
export function Card(props: {
  r: LvReq;
  st: LvState;
  who?: boolean;
  onOpen: (id: number) => void;
  /** Before the title: a box to tick. */
  mark?: ComponentChildren;
  children?: ComponentChildren;
}) {
  const { r, st } = props;
  const [tone] = standing(r);
  return (
    <div class={`lvcard ${r.status} ${tone}`}>
      <div class="lvhd">
        {props.mark}
        <button type="button" class="lvopen" onClick={() => props.onOpen(r.id)}>
          {typeName(st, r.type)}
          {props.who ? ` · ${r.name}` : ''}
        </button>
        <Pill r={r} />
      </div>
      <p>
        {when(r)} · {length(r.mins)}
      </p>
      {r.reason && <p class="lvwhy">“{r.reason}”</p>}
      {r.status === 'wait' && !r.back && r.steps > 1 && (
        <p class="lvstep">
          ขั้นที่ {r.step + 1} จาก {r.steps}
        </p>
      )}
      {r.back && (
        <p class="lvwhy">
          {r.back.by} ขอให้แก้ไข{r.back.note ? `: ${r.back.note}` : ''}
        </p>
      )}
      {r.undo && <p class="lvwhy">ขอยกเลิกวันลานี้{r.undo.note ? `: ${r.undo.note}` : ''}</p>}
      {r.note && <p class="lvwhy">เหตุผลที่ไม่อนุมัติ: {r.note}</p>}
      {r.by && (r.status === 'ok' || r.status === 'no') && (
        <p class="lvstep">
          {r.status === 'no' && 'ไม่'}อนุมัติโดย {r.by}
        </p>
      )}
      {(!!r.files || r.needDoc) && (
        <p class={r.needDoc ? 'lvstep lvneed' : 'lvstep'}>
          <Icon name="clip" /> {r.needDoc ? 'ยังไม่ได้แนบเอกสาร' : `เอกสาร ${r.files} ไฟล์`}
        </p>
      )}
      {props.children}
    </div>
  );
}

const size = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`);

/** The documents of a request, and a button to add some where that is allowed. */
export function Papers(props: {
  house: HouseSession;
  files: LvFile[];
  /** They are uploaded; the caller names them in a request. */
  onAdd?: ((files: LvFile[]) => void) | undefined;
  onRemove?: ((file: LvFile) => void) | undefined;
  disabled?: boolean;
}) {
  const { house, files } = props;
  const [busy, setBusy] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const add = async (list: File[]) => {
    setBusy(true);
    const done: LvFile[] = [];
    try {
      for (const f of list.slice(0, LV_FILES_MAX - files.length)) done.push(await addLeaveFile(house.id, f));
    } catch (e) {
      toast((e instanceof ApiError && ERRORS[e.code]) || errorText(e), 3500);
    }
    setBusy(false);
    if (done.length) props.onAdd?.(done);
  };
  return (
    <>
      {files.map((f) => {
        const picture = f.type.startsWith('image/');
        const url = leaveFileUrl(house.id, f.id);
        return (
          <div class="lvpaper" key={f.id}>
            <a
              href={url}
              target={picture ? '_blank' : undefined}
              rel="noopener"
              download={picture ? undefined : f.name}
            >
              {picture ? <img src={url} alt="" loading="lazy" /> : <Icon name="note" />}
              <span class="lvl">
                <b>{f.name}</b>
                <small>{size(f.size)}</small>
              </span>
            </a>
            {props.onRemove && (
              <button
                type="button"
                class="lvx"
                aria-label={`เอา ${f.name} ออก`}
                disabled={props.disabled || busy}
                onClick={() => props.onRemove?.(f)}
              >
                <Icon name="close" />
              </button>
            )}
          </div>
        );
      })}
      {props.onAdd && files.length < LV_FILES_MAX && (
        <>
          <button
            type="button"
            class="lvdel add"
            disabled={props.disabled || busy}
            onClick={() => pick.current?.click()}
          >
            <Icon name="clip" /> {busy ? 'กำลังอัปโหลด…' : 'แนบเอกสาร'}
          </button>
          <input
            ref={pick}
            type="file"
            multiple
            hidden
            accept={LV_FILE_TYPES.join(',')}
            aria-label="ไฟล์เอกสาร"
            onChange={(e) => {
              const box = e.target as HTMLInputElement;
              void add([...(box.files ?? [])]);
              box.value = '';
            }}
          />
        </>
      )}
    </>
  );
}
