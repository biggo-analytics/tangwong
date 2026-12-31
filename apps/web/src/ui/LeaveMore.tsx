import {
  LV_CARRY_MAX,
  LV_CSV_COLS,
  LV_DAY_MINS,
  LV_HOLIDAYS_MAX,
  LV_WEEK,
  type LvAway,
  type LvCsvCol,
  type LvState,
  type LvYearStart,
  lvParseHolidays,
  lvPeriod,
  lvPeriodRange,
  type Member,
} from '@tangwong/protocol';
import { TH_HOLIDAYS, TH_HOLIDAYS_SOURCE, thHolidayShort } from '@tangwong/protocol/holidays';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { Icon } from './common';
import {
  Avatar,
  Card2,
  DatePick,
  day,
  days,
  MONTHS,
  Pick,
  Row,
  range,
  Stepper,
  Switch,
  useAct,
  WEEK,
} from './LeaveKit';

// Leave requests, phase 2 (ADR 0043): the days a house works, the year start, holidays, adjusting a person's days, the
// CSV and "who is away".

const be = (iso: string) => `${day(iso)} ${Number(iso.slice(0, 4)) + 543}`;
const yearStart = (st: LvState): LvYearStart => st.cfg.yearStart ?? '01-01';
/** The period a number names, as a person reads it: the Buddhist year (a fiscal year says where it begins). */
const periodText = (p: number, ys: LvYearStart) => `${ys === '10-01' ? p + 544 : p + 543}`;

/** Hand a text to the person as a file: a temporary link in this page, never a server address. */
function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Back(props: { to: string; onBack: () => void }) {
  return (
    <button type="button" class="lvback" onClick={props.onBack}>
      <Icon name="chev" /> {props.to}
    </button>
  );
}

/** The cfg a page saves: what it does not change is sent as it is. */
const cfgOf = (st: LvState, patch: { yearStart?: LvYearStart; carry?: number | null; week?: number[] }) => ({
  op: 'cfg' as const,
  on: st.cfg.on,
  types: st.cfg.types,
  steps: st.cfg.steps,
  room: st.cfg.room,
  ...patch,
});

export function YearPage({ house, st, onBack }: { house: HouseSession; st: LvState; onBack: () => void }) {
  const [ys, setYs] = useState<LvYearStart>(yearStart(st));
  const [carry, setCarry] = useState<number | null>(st.cfg.carry ?? null);
  const { busy, act } = useAct(house);
  const now = lvPeriod(st.today, ys);
  const r = lvPeriodRange(now, ys);
  const opts: [LvYearStart, string, string][] = [
    ['01-01', '1 มกราคม', 'ปีปฏิทิน นับ 1 ม.ค. ถึง 31 ธ.ค.'],
    ['10-01', '1 ตุลาคม', 'ปีงบประมาณ นับ 1 ต.ค. ถึง 30 ก.ย.'],
  ];
  return (
    <>
      <Back to="กฎวันลา" onBack={onBack} />
      <h6>ปีเริ่มนับ</h6>
      <div class="nscard">
        {opts.map(([id, t, h]) => (
          <button type="button" key={id} class="lvopt" aria-pressed={ys === id} onClick={() => setYs(id)}>
            <span class="lvl">
              <b>{t}</b>
              <small>{h}</small>
            </span>
            {ys === id && <Icon name="check" />}
          </button>
        ))}
      </div>
      <p class="lvcalc">
        ปีนี้นับ {be(r.from)} ถึง {be(r.to)} วันลาเริ่มใหม่ทุก {ys === '10-01' ? '1 ต.ค.' : '1 ม.ค.'}
      </p>
      <h6>วันลาที่ใช้ไม่หมด</h6>
      <div class="nscard">
        <Switch
          label="ยกไปปีหน้า"
          hint="วันที่เหลือเมื่อสิ้นปีนับเพิ่มให้ปีถัดไป"
          on={carry !== null}
          onChange={(v) => setCarry(v ? 3 : null)}
        />
        {carry !== null && (
          <Row label="ยกได้ไม่เกิน" hint="เกินนี้ถือว่าหมดไป">
            <Stepper
              label="วันที่ยกได้"
              value={carry}
              max={LV_CARRY_MAX}
              show={(n) => `${n} วัน`}
              onChange={(n) => setCarry(Math.max(1, n))}
            />
          </Row>
        )}
      </div>
      <p class="lvnote">
        เปลี่ยนปีเริ่มนับแล้วมีผลทันที ระบบนับวันลาที่ใช้ไปแล้วใหม่ตามปีที่เลือก ส่วนวันและสถานะของคำขอเดิมไม่เปลี่ยน วันที่เหลือยกได้จากปีก่อนหน้าปีเดียว
      </p>
      <button
        type="button"
        class="btn primary lvsend"
        disabled={busy}
        onClick={() => act(cfgOf(st, { yearStart: ys, carry }), 'บันทึกปีเริ่มนับแล้ว', onBack)}
      >
        {busy ? 'กำลังบันทึก…' : 'บันทึก'}
      </button>
    </>
  );
}

/** The weekdays the house works: the others are no days of leave. */
export function WeekPage({ house, st, onBack }: { house: HouseSession; st: LvState; onBack: () => void }) {
  const [week, setWeek] = useState<number[]>(st.cfg.week ?? [...LV_WEEK]);
  const { busy, act } = useAct(house);
  return (
    <>
      <Back to="กฎวันลา" onBack={onBack} />
      <h6>วันทำงานของบ้าน</h6>
      <div class="lvweek">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <button
            type="button"
            key={d}
            aria-pressed={week.includes(d)}
            aria-label={`วัน${['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'][d]}`}
            onClick={() => setWeek(week.includes(d) ? week.filter((x) => x !== d) : [...week, d])}
          >
            {WEEK[d]}
          </button>
        ))}
      </div>
      <p class="lvnote">วันที่ไม่ได้เลือกคือวันหยุดประจำสัปดาห์ ไม่นับเป็นวันลา และระบบไม่ส่งเตือนในวันนั้น วันทำงานวันละ 8 ชั่วโมง</p>
      <p class="lvnote">คำขอที่ส่งไปแล้วไม่ถูกนับใหม่</p>
      <button
        type="button"
        class="btn primary lvsend"
        disabled={busy || !week.length}
        onClick={() => act(cfgOf(st, { week: [...week].sort() }), 'บันทึกวันทำงานแล้ว', onBack)}
      >
        {busy ? 'กำลังบันทึก…' : 'บันทึก'}
      </button>
    </>
  );
}

export function HolPage(props: { house: HouseSession; st: LvState; onBack: () => void; onImport: () => void }) {
  const { house, st } = props;
  const list = st.holidays ?? [];
  const [adding, setAdding] = useState(false);
  const [dayIso, setDayIso] = useState(st.today);
  const [name, setName] = useState('');
  const { busy, act } = useAct(house);
  // the public holidays of a year that the house does not have yet
  const have = new Set(list.map((h) => h.day));
  const missing = Object.entries(TH_HOLIDAYS)
    .filter(([year]) => year >= st.today.slice(0, 4))
    .map(([year, all]) => ({ year: Number(year) + 543, days: all.filter((h) => !have.has(h.day)) }))
    .filter((y) => y.days.length > 0);
  return (
    <>
      <Back to="กฎวันลา" onBack={props.onBack} />
      <h6>วันหยุดบริษัท</h6>
      <p class="lvcalc">ลาคร่อมวันหยุดแล้ว ไม่นับวันหยุดเป็นวันลา เช่น ลา 13–15 เม.ย. หยุดสงกรานต์ 13–14 จะนับ 1 วัน</p>
      <div class="nscard">
        {!list.length && (
          <p class="lvempty" role="status">
            ยังไม่มีวันหยุด
          </p>
        )}
        {list.map((h) => {
          const short = thHolidayShort(h.day, h.name);
          return (
            <div key={h.day} class="lvrow lvhol">
              <span class="lvd">
                {Number(h.day.slice(8))}
                <small>{MONTHS[Number(h.day.slice(5, 7)) - 1]}</small>
              </span>
              <span class="lvl">
                <b>{short}</b>
                <small>
                  {WEEK[new Date(h.day).getUTCDay()]}. ปี {Number(h.day.slice(0, 4)) + 543}
                  {short === h.name ? '' : ` · ${h.name}`}
                </small>
              </span>
              <button
                type="button"
                class="btn lvsmall"
                aria-label={`ลบ ${short}`}
                disabled={busy}
                onClick={() => act({ op: 'hol.del', day: h.day }, `ลบ ${short} แล้ว`)}
              >
                <Icon name="trash" />
              </button>
            </div>
          );
        })}
      </div>
      {list.length >= LV_HOLIDAYS_MAX && <p class="lvbad">เพิ่มได้ไม่เกิน {LV_HOLIDAYS_MAX} วัน</p>}
      {missing.map((y) => (
        <button
          type="button"
          key={y.year}
          class="btn lvsend"
          disabled={busy}
          onClick={() =>
            act(
              { op: 'hol', days: y.days.map((h) => ({ day: h.day, name: h.name })), mode: 'skip' },
              `เติมวันหยุดปี ${y.year} แล้ว ${y.days.length} วัน`,
            )
          }
        >
          <Icon name="calendar" /> เติมวันหยุดปี {y.year} ตามประกาศ {y.days.length} วัน
        </button>
      ))}
      <p class="lvnote">
        วันหยุดปี{' '}
        {Object.keys(TH_HOLIDAYS)
          .map((y) => Number(y) + 543)
          .join(', ')}{' '}
        มาจาก{' '}
        <a href={TH_HOLIDAYS_SOURCE} target="_blank" rel="noopener noreferrer">
          ประกาศของธนาคารแห่งประเทศไทย
        </a>{' '}
        ถ้าบ้านทำงานวันไหน ลบวันนั้นออกได้
      </p>
      {adding ? (
        <>
          <Card2>
            <Row label="วันที่" icon="calendar">
              <DatePick label="วันที่หยุด" value={dayIso} onPick={setDayIso} up />
            </Row>
            <Row label="ชื่อ" icon="note">
              <input
                class="lvtxt"
                aria-label="ชื่อวันหยุด"
                value={name}
                maxLength={60}
                placeholder="ต้องกรอก เช่น วันครบรอบบริษัท"
                onInput={(e) => setName((e.target as HTMLInputElement).value)}
              />
            </Row>
          </Card2>
          <div class="lvacts">
            <button
              type="button"
              class="btn primary lvsmall"
              disabled={busy || !name.trim()}
              onClick={() =>
                act({ op: 'hol', days: [{ day: dayIso, name: name.trim() }], mode: 'update' }, 'เพิ่มวันหยุดแล้ว', () => {
                  setAdding(false);
                  setName('');
                })
              }
            >
              {busy ? 'กำลังบันทึก…' : 'เพิ่ม'}
            </button>
            <button type="button" class="btn lvsmall" onClick={() => setAdding(false)}>
              ยกเลิก
            </button>
          </div>
        </>
      ) : (
        <div class="lvacts">
          <button type="button" class="btn" onClick={() => setAdding(true)}>
            <Icon name="plus" /> เพิ่มวันหยุด
          </button>
          <button type="button" class="btn" onClick={props.onImport}>
            <Icon name="down" /> นำเข้าจาก CSV
          </button>
        </div>
      )}
    </>
  );
}

const SAMPLE = 'วันที่,ชื่อ\r\n2027-01-01,วันขึ้นปีใหม่\r\n13/04/2570,วันสงกรานต์\r\n';

export function HolImport(props: {
  house: HouseSession;
  st: LvState;
  onBack: () => void;
  onList: () => void;
  onRules: () => void;
}) {
  const { house, st } = props;
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [mode, setMode] = useState<'skip' | 'update'>('skip');
  const { busy, act } = useAct(house);
  const pick = useRef<HTMLInputElement>(null);
  const have = new Set((st.holidays ?? []).map((h) => h.day));
  const parsed = file ? lvParseHolidays(file.text) : null;
  const rows = parsed?.rows ?? [];
  const good = rows.filter((r) => !r.error && r.day);
  const fresh = good.filter((r) => !have.has(r.day as string));
  // a day twice in the file counts as a repeat too: the first line wins and the later one is never used
  const again = rows.filter((r) => r.error === 'dup').length;
  const same = good.length - fresh.length;
  const bad = rows.length - good.length - again;
  return (
    <>
      <Back to="กฎวันลา" onBack={props.onRules} />
      <Back to="วันหยุดบริษัท" onBack={props.onList} />
      <h6>นำเข้าวันหยุดจาก CSV</h6>
      <p class="lvnote">
        ไฟล์มี 2 คอลัมน์: วันที่, ชื่อ วันที่เป็น ค.ศ. (2027-04-13) หรือ พ.ศ. (13/04/2570) ก็ได้ แถวแรกจะเป็นหัวตารางหรือไม่ก็ได้
      </p>
      <pre class="lvcode">{'วันที่,ชื่อ\n2027-01-01,วันขึ้นปีใหม่\n13/04/2570,วันสงกรานต์'}</pre>
      <div class="lvacts">
        <input
          ref={pick}
          type="file"
          accept=".csv,text/csv,text/plain"
          hidden
          aria-label="ไฟล์ CSV"
          onChange={async (e) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            if (!f) return;
            if (f.size > 200_000) return toast('ไฟล์ใหญ่เกินไป แบ่งเป็นหลายไฟล์ (ไม่เกิน 200 แถว)', 3500);
            setFile({ name: f.name, text: await f.text() });
          }}
        />
        <button type="button" class="btn" onClick={() => pick.current?.click()}>
          <Icon name="folder" /> เลือกไฟล์ CSV
        </button>
        <button type="button" class="btn" onClick={() => saveFile('holidays-sample.csv', `\uFEFF${SAMPLE}`)}>
          <Icon name="down" /> ดาวน์โหลดไฟล์ตัวอย่าง
        </button>
      </div>
      {file && (
        <>
          <h6>ตัวอย่างก่อนยืนยัน · {file.name}</h6>
          <div class="nscard lvscroll">
            <table class="lvtable2">
              <thead>
                <tr>
                  <th>แถว</th>
                  <th>วันที่</th>
                  <th>ชื่อ</th>
                  <th>ผล</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line}>
                    <td>{r.line}</td>
                    <td>{r.raw}</td>
                    <td>{r.name}</td>
                    <td class={r.error === 'dup' ? 'dup' : r.error ? 'bad' : have.has(r.day as string) ? 'dup' : 'ok'}>
                      {r.error === 'dup'
                        ? 'ซ้ำ ข้าม'
                        : r.error
                          ? 'อ่านไม่ได้'
                          : have.has(r.day as string)
                            ? mode === 'skip'
                              ? 'ซ้ำ ข้าม'
                              : 'ซ้ำ อัปเดตชื่อ'
                            : 'เพิ่ม'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="lvcalc" role="status">
            จะเพิ่ม {fresh.length} วัน · ซ้ำ {same + again} · อ่านไม่ได้ {bad} (แถวที่อ่านไม่ได้จะไม่ถูกนำเข้า)
            {parsed?.more ? ' · อ่านแค่ 200 แถวแรก' : ''}
          </p>
          <h6>ถ้าวันที่ซ้ำกับที่มีอยู่</h6>
          <div class="lvseg">
            {(
              [
                ['skip', 'ข้ามที่ซ้ำ'],
                ['update', 'อัปเดตชื่อ'],
              ] as const
            ).map(([id, t]) => (
              <button type="button" key={id} aria-pressed={mode === id} onClick={() => setMode(id)}>
                {t}
              </button>
            ))}
          </div>
          <button
            type="button"
            class="btn primary lvsend"
            disabled={busy || !good.length}
            onClick={() =>
              act(
                { op: 'hol', days: good.map((r) => ({ day: r.day as string, name: r.name })), mode },
                `นำเข้าวันหยุดแล้ว ${fresh.length} วัน`,
                props.onList,
              )
            }
          >
            {busy ? 'กำลังนำเข้า…' : `นำเข้า ${fresh.length + (mode === 'update' ? same : 0)} วัน`}
          </button>
        </>
      )}
      <p class="lvnote">ไฟล์ใหญ่สุด 200 แถว ถ้าเกินให้แบ่งไฟล์</p>
    </>
  );
}

export function AdjPage(props: { house: HouseSession; st: LvState; members: Member[]; onBack: () => void }) {
  const { house, st, members } = props;
  const [who, setWho] = useState<Member | null>(null);
  const period = st.year;
  const mine = (uid: string) => (st.adjusts ?? []).filter((a) => a.uid === uid && a.period === period);
  if (who)
    return (
      <AdjPerson house={house} st={st} who={who} period={period} onBack={() => setWho(null)} onRules={props.onBack} />
    );
  return (
    <>
      <Back to="กฎวันลา" onBack={props.onBack} />
      <h6>ปรับวันลารายคน</h6>
      <p class="lvnote">เพิ่มหรือลดวันลาของคนใดคนหนึ่งในปีนี้ เช่น ให้พักร้อนเพิ่มตามอายุงาน</p>
      <div class="nscard">
        {members.map((m) => {
          const a = mine(m.uid);
          const text =
            a
              .map(
                (x) =>
                  `${st.cfg.types.find((t) => t.id === x.type)?.name ?? 'ประเภทที่ลบแล้ว'} ${x.days > 0 ? '+' : ''}${x.days}`,
              )
              .join(' · ') || 'ไม่มีการปรับ';
          return (
            <button type="button" key={m.uid} class="lvopt" onClick={() => setWho(m)}>
              <Avatar name={m.name} />
              <span class="lvl">
                <b>{m.name}</b>
                <small>{text}</small>
              </span>
              <Icon name="chev" />
            </button>
          );
        })}
      </div>
    </>
  );
}

function AdjPerson(props: {
  house: HouseSession;
  st: LvState;
  who: Member;
  period: number;
  onBack: () => void;
  onRules: () => void;
}) {
  const { house, st, who, period } = props;
  const have = (st.adjusts ?? []).filter((a) => a.uid === who.uid && a.period === period);
  const [vals, setVals] = useState<Record<number, number>>(
    Object.fromEntries(st.cfg.types.map((t) => [t.id, have.find((a) => a.type === t.id)?.days ?? 0])),
  );
  const [why, setWhy] = useState(have[0]?.reason ?? '');
  const spent = st.usedAll?.[who.uid] ?? {};
  const hint = (t: LvState['cfg']['types'][number]) => {
    const adj = vals[t.id] ?? 0;
    if (!st.usedAll) return `สิทธิ์ ${t.days}${adj ? ` ${adj > 0 ? '+' : '−'} ${Math.abs(adj)}` : ''} วัน`;
    const used = ((spent[t.id]?.used ?? 0) + (spent[t.id]?.wait ?? 0)) / LV_DAY_MINS;
    const left = Math.round((t.days + adj - used) * 100) / 100;
    return `เหลือ ${left} วัน (สิทธิ์ ${t.days}${adj ? ` ${adj > 0 ? '+' : '−'} ${Math.abs(adj)}` : ''} · ใช้ไป ${Math.round(used * 100) / 100})`;
  };
  const { busy, act } = useAct(house);
  const changed = st.cfg.types.some((t) => (vals[t.id] ?? 0) !== (have.find((a) => a.type === t.id)?.days ?? 0));
  return (
    <>
      <Back to="กฎวันลา" onBack={props.onRules} />
      <Back to="ปรับวันลารายคน" onBack={props.onBack} />
      <h6>{who.name} · ปีนี้</h6>
      {st.cfg.types.map((t) => (
        <Card2 key={t.id}>
          <Row label={t.name} hint={hint(t)}>
            <Stepper
              label={`วันที่ปรับ ${t.name}`}
              value={vals[t.id] ?? 0}
              min={-60}
              max={60}
              show={(n) => `${n > 0 ? '+' : ''}${n} วัน`}
              onChange={(n) => setVals({ ...vals, [t.id]: n })}
            />
          </Row>
        </Card2>
      ))}
      <Card2 title="เหตุผลที่ปรับ">
        <Row label="เหตุผล" icon="chat">
          <input
            class="lvtxt"
            aria-label="เหตุผลที่ปรับ"
            value={why}
            maxLength={300}
            placeholder="ต้องกรอก เช่น ทำงานครบ 5 ปี"
            onInput={(e) => setWhy((e.target as HTMLInputElement).value)}
          />
        </Row>
      </Card2>
      <p class="lvnote">คนนั้นเห็นการปรับและเหตุผลในหน้าวันลาของตัวเอง ผู้ปรับต้องมีสิทธิ์ จัดการฟอร์ม</p>
      <button
        type="button"
        class="btn primary lvsend"
        disabled={busy || !changed || !why.trim()}
        onClick={() =>
          act(
            {
              op: 'adj',
              uid: who.uid,
              period,
              items: st.cfg.types.map((t) => ({ type: t.id, days: vals[t.id] ?? 0 })),
              reason: why.trim(),
            },
            `บันทึกการปรับของ ${who.name} แล้ว`,
            props.onBack,
          )
        }
      >
        {busy ? 'กำลังบันทึก…' : 'บันทึกการปรับ'}
      </button>
      {!changed && <p class="lvnote">ยังไม่ได้ปรับอะไร</p>}
      {changed && !why.trim() && <p class="lvbad">ต้องกรอกเหตุผลที่ปรับ</p>}
    </>
  );
}

const COL_TEXT: Record<LvCsvCol, string> = {
  name: 'ชื่อ',
  team: 'ทีม',
  type: 'ประเภท',
  from: 'วันเริ่ม',
  to: 'วันสิ้นสุด',
  days: 'จำนวนวัน',
  status: 'สถานะ',
  by: 'ผู้อนุมัติ',
  no: 'เลขที่',
  pay: 'ค่าจ้าง',
};

export function CsvPage(props: {
  house: HouseSession;
  st: LvState;
  members: Member[];
  onBack: () => void;
  back?: string;
}) {
  const { house, st, members } = props;
  const ys = yearStart(st);
  const [period, setPeriod] = useState(st.year);
  const [type, setType] = useState<number | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [cols, setCols] = useState<LvCsvCol[]>([...LV_CSV_COLS]);
  const [busy, setBusy] = useState(false);
  const seen = useRef(house.lvCsv.value?.n ?? 0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const file = house.lvCsv.value;
  useEffect(() => {
    if (!file || file.n === seen.current) return;
    seen.current = file.n;
    clearTimeout(timer.current);
    setBusy(false);
    saveFile(file.name, file.text);
    toast(`ดาวน์โหลด ${file.name} แล้ว`);
  }, [file]);
  useEffect(() => {
    const err = house.lvError.value;
    if (err) {
      clearTimeout(timer.current);
      setBusy(false);
    }
  }, [house.lvError.value]);
  const periods = [st.year - 2, st.year - 1, st.year, st.year + 1];
  // the first rows the file would hold, from the Worker (the same rule as the file): every column, the switches pick
  useEffect(() => {
    house.send({
      t: 'lv',
      action: {
        op: 'csv',
        period,
        cols: [...LV_CSV_COLS],
        peek: true,
        ...(type !== null ? { type } : {}),
        ...(uid !== null ? { uid } : {}),
      },
    });
  }, [house, period, type, uid]);
  const peek = house.lvPeek.value;
  const sample =
    peek && peek.period === period && peek.type === (type ?? undefined) && peek.uid === (uid ?? undefined)
      ? peek.rows
      : null;
  const shown = LV_CSV_COLS.filter((c) => cols.includes(c));
  return (
    <>
      <Back to={props.back ?? 'กฎวันลา'} onBack={props.onBack} />
      <h6>ส่งออกประวัติการลา</h6>
      <div class="lvkv">
        <Card2>
          <Row label="ช่วงเวลา" icon="calendar">
            <Pick
              label="ช่วงเวลา"
              value={`ปี ${periodText(period, ys)}`}
              items={periods.map((p) => ({ id: String(p), text: `ปี ${periodText(p, ys)}`, on: p === period }))}
              onPick={(id) => setPeriod(Number(id))}
            />
          </Row>
          <Row label="ประเภท" icon="note">
            <Pick
              label="ประเภทที่ส่งออก"
              value={type === null ? 'ทุกประเภท' : (st.cfg.types.find((t) => t.id === type)?.name ?? '?')}
              items={[
                { id: '', text: 'ทุกประเภท', on: type === null },
                ...st.cfg.types.map((t) => ({ id: String(t.id), text: t.name, on: t.id === type })),
              ]}
              onPick={(id) => setType(id ? Number(id) : null)}
            />
          </Row>
          <Row label="คน" icon="friends">
            <Pick
              label="คนที่ส่งออก"
              value={uid === null ? 'ทุกคน' : (members.find((m) => m.uid === uid)?.name ?? '?')}
              search
              items={[
                { id: '', text: 'ทุกคน', on: uid === null },
                ...members.map((m) => ({ id: m.uid, text: m.name, on: m.uid === uid })),
              ]}
              onPick={(id) => setUid(id || null)}
            />
          </Row>
        </Card2>
      </div>
      <Card2 title="คอลัมน์">
        {LV_CSV_COLS.map((c) => (
          <Switch
            key={c}
            label={COL_TEXT[c]}
            hint=""
            on={cols.includes(c)}
            onChange={(v) =>
              setCols(v ? LV_CSV_COLS.filter((x) => x === c || cols.includes(x)) : cols.filter((x) => x !== c))
            }
          />
        ))}
        <div class="lvrow">
          <span class="lvl">
            <b>เหตุผล</b>
            <small>ไม่ส่งออก ผู้ดูแลไม่เห็นเหตุผลอยู่แล้ว</small>
          </span>
          <span class="lvtag">ปิดไว้เสมอ</span>
        </div>
      </Card2>
      <h6>ตัวอย่างไฟล์ (3 แถวแรก)</h6>
      {sample === null && <p class="lvempty">กำลังโหลด</p>}
      {sample !== null && !sample.length && <p class="lvempty">ยังไม่มีการลาในช่วงนี้</p>}
      {sample !== null && sample.length > 0 && shown.length > 0 && (
        <div class="nscard lvpeek">
          <table class="lvtable2">
            <thead>
              <tr>
                {shown.map((c) => (
                  <th key={c}>{COL_TEXT[c]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sample.map((r, i) => (
                <tr key={i}>
                  {shown.map((c) => (
                    <td key={c}>{r[LV_CSV_COLS.indexOf(c)]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <button
        type="button"
        class="btn primary lvsend"
        disabled={busy || !cols.length}
        onClick={() => {
          setBusy(true);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            setBusy(false);
            toast('ยังไม่ได้รับไฟล์จากบ้าน ลองใหม่อีกครั้ง', 3500);
          }, 10000);
          house.send({
            t: 'lv',
            action: { op: 'csv', period, cols, ...(type !== null ? { type } : {}), ...(uid !== null ? { uid } : {}) },
          });
        }}
      >
        <Icon name="down" /> {busy ? 'กำลังสร้างไฟล์…' : 'ดาวน์โหลด CSV'}
      </button>
      {!cols.length && <p class="lvbad">เลือกอย่างน้อยหนึ่งคอลัมน์</p>}
      <p class="lvnote">ไฟล์เป็น UTF-8 เปิดใน Excel ได้ ส่งออกได้เฉพาะคนที่มีสิทธิ์ “ดูการลาทั้งหมด”</p>
    </>
  );
}

/** What everybody has left of each type this year. */
function Left(props: { house: HouseSession; st: LvState; members: Member[]; onOpen: (uid: string) => void }) {
  const { house, st, members } = props;
  useEffect(() => {
    house.send({ t: 'lv', action: { op: 'people' } });
  }, [house, st]);
  const rows = house.lvPeople.value;
  if (!rows) return <p class="lvempty">กำลังโหลด</p>;
  return (
    <>
      <h6>วันลาที่เหลือปี {periodText(st.year, yearStart(st))}</h6>
      <div class="nscard">
        {rows
          .filter((p) => p.bal)
          .map((p) => {
            const name = members.find((m) => m.uid === p.uid)?.name ?? 'อดีตสมาชิก';
            return (
              <button type="button" key={p.uid} class="lvopt" onClick={() => props.onOpen(p.uid)}>
                <Avatar name={name} />
                <span class="lvl">
                  <b>
                    {name}
                    {p.team && <span class="lvtag">{p.team}</span>}
                  </b>
                  <span class="lvdays">
                    {st.cfg.types.map((t) => {
                      const b = p.bal?.[t.id];
                      if (!b?.total) return null;
                      const rest = b.total - b.used - b.wait;
                      return (
                        <i key={t.id} class={rest <= 0 ? 't1' : ''}>
                          {t.name.replace('ลา', '')} {days(rest)}/{days(b.total)}
                          {b.wait ? ` · รอ ${days(b.wait)}` : ''}
                        </i>
                      );
                    })}
                  </span>
                </span>
                <Icon name="chev" />
              </button>
            );
          })}
      </div>
      <p class="lvnote">ตัวเลขคือวันที่เหลือจากสิทธิ์ทั้งปี หักวันที่ลาแล้วและวันที่รออนุมัติ กดชื่อเพื่อดูประวัติทั้งปี</p>
    </>
  );
}

/** "Who is away": a month of approved leave, then one person's year. Dates and type, never a reason. */
export function Away({ house, st, members }: { house: HouseSession; st: LvState; members: Member[] }) {
  const ys = yearStart(st);
  const [month, setMonth] = useState(st.today.slice(0, 7));
  const [person, setPerson] = useState<string | null>(null);
  const [csv, setCsv] = useState(false);
  const [left, setLeft] = useState(false);
  const away = house.lvAway.value;
  const per = lvPeriodRange(lvPeriod(`${month}-01`, ys), ys);
  const from = person ? per.from : `${month}-01`;
  const to = person
    ? per.to
    : `${month}-${new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()}`;
  useEffect(() => {
    house.send({ t: 'lv', action: { op: 'away', from, to } });
  }, [house, from, to]);
  if (csv) return <CsvPage house={house} st={st} members={members} onBack={() => setCsv(false)} back="ใครลาบ้าง" />;
  const ready = away && away.from === from && away.to === to;
  const rows: LvAway[] = ready ? away.rows : [];
  const tname = (id: number) => st.cfg.types.find((t) => t.id === id)?.name ?? 'ประเภทที่ลบแล้ว';
  const tcls = (id: number) =>
    `t${
      Math.max(
        0,
        st.cfg.types.findIndex((t) => t.id === id),
      ) % 3
    }`;
  const step = (n: number) => {
    const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const monthText = `${MONTHS[Number(month.slice(5, 7)) - 1]} ${Number(month.slice(0, 4)) + 543}`;
  if (person) {
    const p = rows.find((r) => r.uid === person);
    const byMonth = new Map<string, LvAway['items']>();
    for (const i of p?.items ?? []) byMonth.set(i.from.slice(0, 7), [...(byMonth.get(i.from.slice(0, 7)) ?? []), i]);
    return (
      <>
        <p class="lvnote">{st.can.all ? 'คุณเห็นทุกคนในบ้าน (สิทธิ์ “ดูการลาทั้งหมด”)' : 'คุณเห็นเฉพาะคนที่คุณอนุมัติ'}</p>
        <Back to="ใครลาบ้าง" onBack={() => setPerson(null)} />
        <h6>
          {p?.name ?? members.find((m) => m.uid === person)?.name ?? 'อดีตสมาชิก'} · ปี{' '}
          {periodText(lvPeriod(from, ys), ys)}
        </h6>
        <div class="lvbal">
          {st.cfg.types.map((t) => {
            const b = p?.bal[t.id];
            const total = b?.total ?? t.days * LV_DAY_MINS;
            return (
              <div key={t.id} class="lvbc">
                <b>
                  {days(total - (b?.used ?? 0))}
                  <span> / {days(total)}</span>
                </b>
                <small>{t.name} เหลือ</small>
              </div>
            );
          })}
        </div>
        {!ready && <p class="lvempty">กำลังโหลด</p>}
        {ready && !p && <p class="lvempty">ยังไม่เคยลาในปีนี้</p>}
        {[...byMonth.entries()].map(([m, items]) => (
          <Card2 key={m} title={`${MONTHS[Number(m.slice(5)) - 1]} ${Number(m.slice(0, 4)) + 543}`}>
            {items.map((i) => (
              <div key={`${i.from}-${i.type}`} class="lvrow">
                <span class="lvl">
                  <b>
                    {tname(i.type)} · {days(i.mins)} วัน
                  </b>
                  <small>
                    {range(i.from, i.to)}
                    {i.auto ? ' · ไม่ต้องอนุมัติ' : i.by ? ` · อนุมัติโดย ${i.by}` : ''}
                  </small>
                </span>
              </div>
            ))}
          </Card2>
        ))}
        <p class="lvnote">ไม่แสดงเหตุผลการลา</p>
      </>
    );
  }
  const total = rows.reduce((n, r) => n + r.items.reduce((s, i) => s + i.mins, 0), 0);
  const views = st.can.all && (
    <div class="lvseg">
      {[false, true].map((v) => (
        <button type="button" key={String(v)} aria-pressed={left === v} onClick={() => setLeft(v)}>
          {v ? 'วันลาที่เหลือ' : 'ลาเดือนไหน'}
        </button>
      ))}
    </div>
  );
  if (left)
    return (
      <>
        {views}
        <Left house={house} st={st} members={members} onOpen={setPerson} />
      </>
    );
  return (
    <>
      <p class="lvnote">{st.can.all ? 'คุณเห็นทุกคนในบ้าน (สิทธิ์ “ดูการลาทั้งหมด”)' : 'คุณเห็นเฉพาะคนที่คุณอนุมัติ'}</p>
      {views}
      <div class="lvmon">
        <button type="button" aria-label="เดือนก่อน" onClick={() => step(-1)}>
          ‹
        </button>
        <b>{monthText}</b>
        <button type="button" aria-label="เดือนถัดไป" onClick={() => step(1)}>
          ›
        </button>
      </div>
      {!ready && <p class="lvempty">กำลังโหลด</p>}
      {ready && !rows.length && <p class="lvempty">เดือนนี้ไม่มีใครลา</p>}
      {ready && rows.length > 0 && (
        <>
          <h6>
            ลาเดือนนี้ {rows.length} คน · รวม {days(total)} วัน
          </h6>
          <div class="nscard">
            {rows.map((r) => (
              <button type="button" key={r.uid} class="lvopt" onClick={() => setPerson(r.uid)}>
                <Avatar name={r.name} />
                <span class="lvl">
                  <b>{r.name}</b>
                  <span class="lvdays">
                    {r.items.map((i) => (
                      <i key={`${i.from}-${i.type}`} class={tcls(i.type)}>
                        {tname(i.type).replace('ลา', '')} {range(i.from, i.to)}
                      </i>
                    ))}
                  </span>
                </span>
                <span class="lvcnt">{days(r.items.reduce((s, i) => s + i.mins, 0))} วัน</span>
                <Icon name="chev" />
              </button>
            ))}
          </div>
          <p class="lvnote">กดชื่อเพื่อดูประวัติการลาทั้งปี แยกรายเดือน ไม่แสดงเหตุผล</p>
        </>
      )}
      {st.can.all && (
        <button type="button" class="btn" onClick={() => setCsv(true)}>
          <Icon name="down" /> ส่งออก CSV
        </button>
      )}
    </>
  );
}
