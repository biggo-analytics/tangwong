import {
  LV_BACK_DAYS,
  LV_DAY_MINS,
  type LvFile,
  type LvPart,
  type LvReq,
  type LvState,
  lvClash,
  lvEarliest,
  lvFiling,
  lvMinutes,
  lvPeriod,
  lvReturn,
  type Member,
} from '@tangwong/protocol';
import { thHolidayShort } from '@tangwong/protocol/holidays';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession, LeaveSpot } from '../lib/house';
import { Card2, DatePick, day, days, length, Pick, Row, SLOTS, useAct } from './LeaveKit';
import { dayName, memberName, PAY_TEXT, Papers, stepText, thaiDay, typeName, when } from './LeaveParts';

// Asking for leave (ADR 0043, ADR 0056): a new request, one for somebody else, or a request that is changed. The page
// shows what the Worker will say before anything is sent, with the same rules.

/** What each part of a day is called when the leave is several days, and when it is one. */
const PARTS: [LvPart, string, string][] = [
  ['full', 'เต็มวันทุกวัน', 'เต็มวัน'],
  ['pm', 'วันแรกครึ่งบ่าย', 'ครึ่งวันบ่าย'],
  ['am', 'วันสุดท้ายครึ่งเช้า', 'ครึ่งวันเช้า'],
  ['hours', 'ระบุเวลา (ลาเป็นชั่วโมง)', 'ระบุเวลา (ลาเป็นชั่วโมง)'],
];

/** A half hour of the day as one that the lists of times have; `least` leaves room for a start before an end. */
const slotOf = (half: number, least: 0 | 1) =>
  SLOTS[Math.min(SLOTS.length - 2 + least, Math.max(least, half - 16))] ?? SLOTS[0]!;

/** The days left of each type: used and waiting ones fill the bar. */
function Balance({ st, year }: { st: LvState; year: number }) {
  return (
    <div class="lvbal">
      {st.cfg.types.map((t) => {
        const u = st.used[year]?.[t.id];
        const total = t.days * LV_DAY_MINS + (st.extra?.[year]?.[t.id] ?? 0);
        const [used, wait] = [u?.used ?? 0, u?.wait ?? 0];
        const part = (n: number) => ({ width: `${total > 0 ? Math.min(100, (n / total) * 100) : 0}%` });
        return (
          <div key={t.id}>
            <small>{t.name}</small>
            <b>
              {days(total - used - wait)}
              <span> / {days(total)} วัน</span>
            </b>
            <i class="lvbar" aria-hidden="true">
              <i style={part(used)} />
              <i class="wait" style={part(wait)} />
            </i>
          </div>
        );
      })}
    </div>
  );
}

export function LeaveAsk(props: {
  house: HouseSession;
  st: LvState;
  members: Member[];
  /** The request that is changed; left out for a new one. */
  old?: LvReq;
  /** What a new one is filled in with. */
  spot?: LeaveSpot | undefined;
  onDone: () => void;
}) {
  const { house, st, members, old, spot } = props;
  const types = st.cfg.types;
  const at = spot?.t1;
  // a time needs a type that can be taken by the hour
  const usual = types.find((x) => at !== undefined && x.hourly) ?? types[0];
  const [type, setType] = useState(old?.type ?? usual?.id ?? 0);
  /** The days as they were picked; until then the first day this type can start on. */
  const [picked, setPicked] = useState<[from: string, to: string] | undefined>(
    old ? [old.from, old.to] : spot && [spot.day, spot.day],
  );
  const [part, setPart] = useState<LvPart>(old?.part ?? (at !== undefined && usual?.hourly ? 'hours' : 'full'));
  const [t1, setT1] = useState(old?.t1 ?? (at === undefined ? '13:00' : slotOf(Math.floor(at / 30), 0)));
  const [t2, setT2] = useState(
    old?.t2 ?? (at === undefined ? '16:00' : slotOf(Math.ceil((at + (spot?.mins ?? 60)) / 30), 1)),
  );
  const [why, setWhy] = useState(old?.reason ?? '');
  const [cover, setCover] = useState(old?.cover ?? '');
  const [who, setWho] = useState('');
  const [files, setFiles] = useState<LvFile[]>([]);
  const { busy, act } = useAct(house);
  // the members this person may file for
  const helps = !old && (st.can.forms || st.can.approve);
  useEffect(() => {
    if (helps) house.send({ t: 'lv', action: { op: 'people' } });
  }, [house, helps]);
  const people = helps ? (house.lvPeople.value ?? []) : [];
  const others = people.filter((p) => p.file);

  const t = types.find((x) => x.id === type) ?? types[0];
  if (!t) return <p class="lvnote">ยังไม่มีประเภทการลา ให้ผู้ดูแลตั้งที่แท็บ กฎวันลา</p>;
  const names = new Map((st.holidays ?? []).map((h) => [h.day, thHolidayShort(h.day, h.name)]));
  const closed = new Set(names.keys());
  const soon = lvEarliest(t.advance, st.today);
  const first = t.every ? soon : (lvReturn(lvEarliest(-1, soon), closed, st.cfg.week) ?? soon);
  const [from, to] = picked ?? [first, first];
  /** A start after the end takes the end along, and the other way round. */
  const pick = (a: string, b: string, last: string) => setPicked(a > b ? [last, last] : [a, b]);
  const hours = part === 'hours';
  const end = hours ? from : to;
  const one = from === end;
  const span = { from, to: end, part, ...(hours ? { t1, t2 } : {}) };
  const mins = lvMinutes(span, closed, { week: st.cfg.week, every: t.every });
  const back = part === 'am' || hours ? end : lvReturn(end, closed, st.cfg.week);
  const ys = st.cfg.yearStart ?? '01-01';
  const year = lvPeriod(from, ys);

  // the days left once this is counted: my own, or those of somebody else when I may see them
  const theirs = year === st.year ? people.find((p) => p.uid === who)?.bal?.[t.id] : undefined;
  const spent = who ? theirs : st.used[year]?.[t.id];
  const total = who ? theirs?.total : t.days * LV_DAY_MINS + (st.extra?.[year]?.[t.id] ?? 0);
  const again = old && old.type === t.id && lvPeriod(old.from, ys) === year ? old.mins : 0;
  const rest = total === undefined ? undefined : total + again - (spent?.used ?? 0) - (spent?.wait ?? 0) - (mins ?? 0);

  // a request that starts no earlier than before keeps the day it was first filed
  const filed = old && from >= old.from ? thaiDay(old.at) : st.today;
  const past = t.back ?? LV_BACK_DAYS;
  const filing = lvFiling(t.advance, from, filed, past);
  const clash = who
    ? undefined
    : st.mine.find((r) => r.id !== old?.id && (r.status === 'ok' || r.status === 'wait') && lvClash(span, r));

  // every reason the button is shut, in words
  const stuck: string[] = [];
  if (mins === undefined) stuck.push('ช่วงวันที่หรือเวลาไม่ถูกต้อง');
  else if (mins === 0) stuck.push('ช่วงนี้ไม่มีวันทำงาน เลือกวันอื่น');
  if (filing === 'late')
    stuck.push(
      `${t.name}ต้องยื่นก่อนวันลาอย่างน้อย ${t.advance} วัน เลือกวันเริ่มตั้งแต่ ${day(lvEarliest(t.advance, filed))} เป็นต้นไป`,
    );
  if (filing === 'past') stuck.push(past ? `${t.name}ยื่นย้อนหลังได้ไม่เกิน ${past} วัน` : `${t.name}ยื่นย้อนหลังไม่ได้`);
  if (filing === 'far') stuck.push('ขอลาล่วงหน้าได้ถึงสิ้นปีหน้าเท่านั้น');
  if (mins && t.run && mins > t.run * LV_DAY_MINS) stuck.push(`${t.name}ลาได้ครั้งละไม่เกิน ${t.run} วัน`);
  if (mins && rest !== undefined && rest < 0)
    stuck.push(`${t.name}เหลือ ${days(rest + mins)} วัน แต่ขอ ${days(mins)} วัน วันลาไม่พอ`);
  if (mins && clash) stuck.push(`คุณมี${typeName(st, clash.type)} ${when(clash)} อยู่แล้ว`);

  const off = t.every ? [] : [...names].filter(([d]) => d >= from && d <= end);
  const papers = !!t.doc && (mins ?? 0) >= t.doc * LV_DAY_MINS && !files.length && !old?.files;
  const auto = t.mode === 'auto';
  const asker = who ? memberName(members, who) : 'คุณ';
  const route = st.route ?? [];
  // an owner whom nobody in the house approves: the request passes at once, and nobody is told
  const alone = !who && !auto && !route.length;
  const hears = (st.hears ?? []).map((uid) => memberName(members, uid)).join(' และ ');
  const slots = SLOTS.map((x) => ({ id: x, text: x }));
  const partText = (p: (typeof PARTS)[number]) => (one ? p[2] : p[1]);
  const wish = { type: t.id, ...span, reason: why.trim(), ...(cover ? { cover } : {}) };
  return (
    <>
      {!old && !who && (
        <Card2
          title={ys === '10-01' ? `วันลาที่เหลือรอบ ต.ค. ${year + 543}–ก.ย. ${year + 544}` : `วันลาที่เหลือปี ${year + 543}`}
        >
          <Balance st={st} year={year} />
        </Card2>
      )}
      <Card2 title="รายละเอียด">
        {others.length > 0 && (
          <Row label="ผู้ลา" icon="friends">
            <Pick
              label="ผู้ลา"
              value={who ? memberName(members, who) : 'ตัวฉันเอง'}
              search
              foot="ยื่นแทนได้เฉพาะคนที่คุณอนุมัติ หรือทุกคนถ้าคุณมีสิทธิ์ “จัดการฟอร์ม” คนนั้นจะได้รับแจ้ง"
              items={[
                { id: '', text: 'ตัวฉันเอง', on: !who },
                ...others.map((p) => ({
                  id: p.uid,
                  text: memberName(members, p.uid),
                  ...(p.team ? { hint: p.team } : {}),
                  on: p.uid === who,
                })),
              ]}
              onPick={(uid) => {
                setWho(uid);
                if (uid === cover) setCover('');
              }}
            />
          </Row>
        )}
        <Row label="ประเภท" icon="note">
          <Pick
            label="ประเภทการลา"
            value={`${t.name}${auto ? ' (ลาได้เลย)' : ''}`}
            items={types.map((x) => ({
              id: String(x.id),
              text: x.name,
              hint: x.mode === 'auto' ? 'ลาได้เลย' : 'ต้องอนุมัติ',
              on: x.id === t.id,
            }))}
            onPick={(id) => {
              setType(Number(id));
              if (!types.find((x) => x.id === Number(id))?.hourly && hours) setPart('full');
            }}
          />
        </Row>
        <Row label={hours ? 'วันที่' : 'เริ่ม'} icon="calendar">
          <DatePick label={hours ? 'วันที่' : 'วันเริ่ม'} value={from} off={names} onPick={(v) => pick(v, to, v)} />
        </Row>
        {!hours && (
          <Row label="ถึง" icon="calendar">
            <DatePick label="วันสุดท้าย" value={to} off={names} onPick={(v) => pick(from, v, v)} />
          </Row>
        )}
        <Row label="ช่วงเวลา" icon="moon">
          <Pick
            label="ช่วงเวลา"
            value={partText(PARTS.find((p) => p[0] === part) ?? PARTS[0]!)}
            items={PARTS.filter((p) => p[0] !== 'hours' || t.hourly).map((p) => ({
              id: p[0],
              text: partText(p),
              on: p[0] === part,
            }))}
            onPick={(id) => setPart(id as LvPart)}
            foot={t.hourly ? undefined : `${t.name}ลาเป็นชั่วโมงไม่ได้ ผู้ดูแลเปิดได้ที่แท็บ กฎวันลา`}
          />
        </Row>
        {hours && (
          <>
            <Row label="ตั้งแต่" icon="clock">
              <Pick
                label="ตั้งแต่เวลา"
                value={`${t1} น.`}
                items={slots.map((x) => ({ ...x, on: x.id === t1 }))}
                onPick={setT1}
              />
            </Row>
            <Row label="ถึงเวลา" icon="clock">
              <Pick
                label="ถึงเวลา"
                value={`${t2} น.`}
                items={slots.map((x) => ({ ...x, on: x.id === t2 }))}
                onPick={setT2}
              />
            </Row>
          </>
        )}
        <Row label="เหตุผล" icon="chat">
          <input
            class="lvtxt"
            aria-label="เหตุผล"
            value={why}
            maxLength={300}
            placeholder="ต้องกรอก เช่น กลับบ้านต่างจังหวัด"
            onInput={(e) => setWhy((e.target as HTMLInputElement).value)}
          />
        </Row>
        <Row label="ฝากงานไว้กับ" icon="hand">
          <Pick
            label="ฝากงานไว้กับ"
            value={cover ? memberName(members, cover) : 'ไม่ระบุ'}
            search
            foot="คนที่ดูแลงานแทนจะรู้ว่าคุณลาวันไหน ไม่เห็นประเภทและเหตุผล"
            items={[
              { id: '', text: 'ไม่ระบุ', on: !cover },
              ...members
                .filter((m) => m.uid !== (who || house.uid))
                .map((m) => ({ id: m.uid, text: m.name, on: m.uid === cover })),
            ]}
            onPick={setCover}
          />
        </Row>
      </Card2>
      {!old && (
        <Card2 title="เอกสาร">
          <Papers
            house={house}
            files={files}
            disabled={busy}
            onAdd={(more) => setFiles((have) => [...have, ...more])}
            onRemove={(f) => {
              setFiles((have) => have.filter((x) => x.id !== f.id));
              house.send({ t: 'lv', action: { op: 'file.del', file: f.id } });
            }}
          />
        </Card2>
      )}
      <div class="lvsum" aria-live="polite">
        {!mins ? (
          <p>{mins === 0 ? 'ช่วงนี้ไม่มีวันทำงาน' : 'ช่วงวันที่หรือเวลาไม่ถูกต้อง'}</p>
        ) : (
          <>
            <p>
              <small>นับเป็น</small> <b>{length(mins)}</b>
            </p>
            {rest !== undefined && (
              <p>
                <small>เหลือหลังลา</small> <b>{days(rest)} วัน</b>
              </p>
            )}
            {back && (
              <p>
                <small>กลับมาทำงาน</small> <b>{dayName(back)}</b>
              </p>
            )}
          </>
        )}
      </div>
      <p class="lvnote">
        {t.pay && t.pay !== 'full' ? `ลาประเภทนี้${PAY_TEXT[t.pay]} · ` : ''}
        {t.every ? 'นับทุกวันรวมวันหยุด' : 'ไม่นับวันหยุดประจำสัปดาห์และวันหยุดบริษัท'}
        {hours ? ' · 1 วัน = 8 ชม. ไม่นับพักเที่ยง 12–13 น.' : ''}
        {off.length > 0
          ? ` · ช่วงนี้มี ${off
              .slice(0, 3)
              .map(([d, name]) => `${name} (${day(d)})`)
              .join(', ')}${off.length > 3 ? ` และอีก ${off.length - 3} วัน` : ''}`
          : ''}
      </p>
      {papers && <p class="lvwarn">ลาตั้งแต่ {t.doc} วันต้องมีเอกสาร เช่น ใบรับรองแพทย์ แนบทีหลังที่หน้าใบลาได้</p>}
      <div class="lvto">
        {alone ? (
          <p>ไม่มีใครต้องอนุมัติ คำขอของคุณผ่านทันที</p>
        ) : auto ? (
          <p>
            ลาได้เลย ไม่ต้องรออนุมัติ
            {who ? ' แจ้งหัวหน้าให้' : hears && ` แจ้ง ${hears} ให้`}
          </p>
        ) : who ? (
          <p>ส่งให้ผู้อนุมัติของ {asker}</p>
        ) : (
          <ol class="lvway" aria-label="ส่งให้อนุมัติตามลำดับ">
            {route.map((s, i) => (
              <li key={i}>{stepText(s, members)}</li>
            ))}
          </ol>
        )}
        <small>
          เหตุผลและเอกสารเห็นเฉพาะ{asker}
          {alone || (auto && !who && !hears) ? '' : auto ? 'กับคนที่ได้รับแจ้ง' : 'กับผู้อนุมัติ'} ส่วนชื่อ ประเภท และวันลา คนที่มีสิทธิ์
          “ดูการลาทั้งหมด” เห็นด้วย
          {st.shown && ` เมื่อลาได้แล้ว ทุกคนในบ้านเห็นชื่อ${st.shown === 'type' ? ' ประเภท และ' : 'และ'}วันเวลาในปฏิทินกับที่ชื่อคุณ`}
        </small>
      </div>
      {stuck.length > 0 && (
        <div class="lvwarn bad" role="status">
          <b>ยังส่งไม่ได้</b>
          <ul>
            {stuck.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      )}
      {!stuck.length && !why.trim() && (
        <p class="lvnote lvhint" role="status">
          ยังไม่ได้กรอกเหตุผล
        </p>
      )}
      <button
        type="button"
        class="btn primary lvsend"
        disabled={stuck.length > 0 || !why.trim() || busy}
        onClick={() =>
          act(
            old
              ? { op: 'edit', id: old.id, ...wish }
              : {
                  op: 'new',
                  ...wish,
                  ...(files.length ? { files: files.map((f) => f.id) } : {}),
                  ...(who ? { for: who } : {}),
                },
            who
              ? `${auto ? 'แจ้งลา' : 'ส่งคำขอ'}แทน ${asker} แล้ว`
              : alone
                ? 'ลงวันลาแล้ว'
                : auto
                  ? `แจ้งลาแล้ว${hears ? ` แจ้ง ${hears} ให้แล้ว` : ''}`
                  : `ส่งคำขอแล้ว รอ ${route[0] ? stepText(route[0], members) : 'ผู้อนุมัติ'} อนุมัติ`,
            () => {
              setWhy('');
              setFiles([]);
              if (!who) return props.onDone();
              // it is not among my own requests: the form is ready for the next person
              setWho('');
              setCover('');
              setPicked(undefined);
            },
          )
        }
      >
        {busy ? 'กำลังส่ง…' : old ? 'บันทึกและส่งใหม่' : auto ? 'แจ้งลา' : alone ? 'ลงวันลา' : 'ส่งคำขอ'}
      </button>
    </>
  );
}
