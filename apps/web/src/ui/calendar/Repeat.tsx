import type { CalOff, CalRule, CalUnit } from '@tangwong/protocol';
import { CAL_WEEKDAYS, calDay, calPlus, calRuleText, calWeekday } from '@tangwong/protocol/calendar-words';
import { useState } from 'preact/hooks';
import { DatePick, Pick, Row, Stepper, WEEK } from '../LeaveKit';
import { later, WEEKDAYS_SHORT, weekday } from '../tasks/views/dates';
import { agenda, type WorkDays } from './agenda';

/** How something repeats: one of the usual ways, or put together by hand, with the days it really falls on under it. */

const UNITS: Record<CalUnit, string> = {
  day: 'วัน',
  week: 'สัปดาห์',
  month: 'เดือน ในวันที่เดิม',
  nth: 'เดือน ในวันเดิมของสัปดาห์',
  year: 'ปี',
};
const OFFS: [CalOff, string][] = [
  ['keep', 'นัดตามเดิม'],
  ['skip', 'เว้นครั้งนั้น'],
  ['before', 'เลื่อนมาวันทำงานก่อนหน้า'],
  ['after', 'เลื่อนไปวันทำงานถัดไป'],
];
/** Monday first. */
const DAYS = [1, 2, 3, 4, 5, 6, 0];
const NEXT = 6;
/** How many days ahead the preview looks for them. */
const LOOK = 3 * 366;

/** What makes two rules the same way of repeating: not when they end, nor what holidays do. */
const way = ({ unit, every, days }: CalRule) => `${unit} ${every} ${[...(days ?? [])].sort().join()}`;

export function Repeat(p: {
  day: string;
  rule: CalRule | undefined;
  work: WorkDays;
  off: ReadonlyMap<string, string>;
  onChange: (rule: CalRule | undefined) => void;
}) {
  const { day, rule, work } = p;
  const today = calWeekday(day);
  const usual: Record<string, CalRule> = {
    day: { unit: 'day', every: 1 },
    work: { unit: 'week', every: 1, days: [...work.week].sort(), off: 'skip' },
    week: { unit: 'week', every: 1, days: [today] },
    month: { unit: 'month', every: 1 },
    nth: { unit: 'nth', every: 1 },
    year: { unit: 'year', every: 1 },
  };
  const like = rule && Object.keys(usual).find((id) => way(usual[id]!) === way(rule));
  const [own, setOwn] = useState(!!rule && !like);
  const at = rule ? (own ? 'own' : (like ?? 'own')) : 'none';
  const items = [
    { id: 'none', text: 'ไม่ซ้ำ', on: at === 'none' },
    ...Object.entries(usual).map(([id, r]) => ({
      id,
      text: id === 'work' ? 'ทุกวันทำงาน' : calRuleText({ unit: r.unit, every: 1, ...(r.days && { days: r.days }) }, day),
      ...(id === 'work' && { hint: 'เว้นวันหยุดของบ้าน' }),
      on: at === id,
    })),
    { id: 'own', text: 'กำหนดเอง…', on: at === 'own' },
  ];
  const change = (part: Partial<CalRule>) => rule && p.onChange({ ...rule, ...part });
  const end = rule?.until ? 'until' : rule?.count ? 'count' : 'none';
  const ends = [
    { id: 'none', text: 'ไม่มีกำหนด', on: end === 'none' },
    { id: 'until', text: 'ถึงวันที่…', on: end === 'until' },
    { id: 'count', text: 'ครบจำนวนครั้ง…', on: end === 'count' },
  ];
  const next = rule ? agenda.value?.dates(day, rule, work, calPlus(day, -31), calPlus(day, LOOK), NEXT) : undefined;
  return (
    <>
      <Row label="ซ้ำ" icon="replay">
        <Pick
          label="ซ้ำ"
          value={items.find((i) => i.on)!.text}
          items={items}
          onPick={(id) => {
            setOwn(id === 'own');
            if (id === 'none') p.onChange(undefined);
            else if (id === 'own') p.onChange(rule ?? usual.week);
            else
              p.onChange({
                ...usual[id]!,
                ...(rule?.until && { until: rule.until }),
                ...(rule?.count && { count: rule.count }),
              });
          }}
        />
      </Row>
      {rule && at === 'own' && (
        <Row label="ทุก">
          <Stepper label="ความถี่" value={rule.every} min={1} max={99} onChange={(every) => change({ every })} />
          <Pick
            label="หน่วย"
            value={UNITS[rule.unit]}
            items={(Object.keys(UNITS) as CalUnit[]).map((id) => ({ id, text: UNITS[id], on: id === rule.unit }))}
            onPick={(id) => {
              const { days: _days, ...rest } = rule;
              p.onChange({ ...rest, unit: id as CalUnit, ...(id === 'week' && { days: [today] }) });
            }}
          />
        </Row>
      )}
      {rule?.unit === 'week' && at === 'own' && (
        <fieldset class="lvrow cal-wdays" aria-label="วันในสัปดาห์">
          {DAYS.map((d) => {
            const days = rule.days ?? [today];
            const on = days.includes(d);
            return (
              <button
                type="button"
                key={d}
                aria-label={`วัน${CAL_WEEKDAYS[d]}`}
                aria-pressed={on}
                disabled={on && days.length === 1}
                onClick={() => change({ days: on ? days.filter((x) => x !== d) : [...days, d].sort() })}
              >
                {WEEK[d]}
              </button>
            );
          })}
        </fieldset>
      )}
      {rule && (
        <>
          <Row label="สิ้นสุด">
            {rule.count !== undefined && (
              <Stepper
                label="จำนวนครั้ง"
                value={rule.count}
                min={1}
                max={500}
                show={(n) => `${n} ครั้ง`}
                onChange={(count) => change({ count })}
              />
            )}
            {rule.until && (
              <DatePick
                label="วันสิ้นสุด"
                value={rule.until}
                off={p.off}
                onPick={(until) => change({ until: later(day, until) })}
              />
            )}
            <Pick
              label="สิ้นสุด"
              value={ends.find((i) => i.on)!.text.replace('…', '')}
              items={ends}
              onPick={(id) => {
                const { until: _until, count: _count, ...rest } = rule;
                p.onChange({
                  ...rest,
                  ...(id === 'until' && { until: calPlus(day, 90) }),
                  ...(id === 'count' && { count: 10 }),
                });
              }}
            />
          </Row>
          <Row label="ถ้าตรงวันหยุด">
            <Pick
              label="ถ้าตรงวันหยุด"
              value={OFFS.find(([id]) => id === (rule.off ?? 'keep'))![1]}
              items={OFFS.map(([id, text]) => ({ id, text, on: id === (rule.off ?? 'keep') }))}
              onPick={(id) => change({ off: id as CalOff })}
            />
          </Row>
          {next && (
            <p class="cal-next">
              {next.length
                ? next.map((t) => (
                    <span key={t.own} class={t.own === t.day ? '' : 'moved'} title={p.off.get(t.day)}>
                      {WEEKDAYS_SHORT[weekday(t.day)]} {calDay(t.day)}
                    </span>
                  ))
                : 'ไม่ตรงกับวันไหนเลย ลองเปลี่ยนวันหรือวันสิ้นสุด'}
              {next.length === NEXT && '…'}
            </p>
          )}
        </>
      )}
    </>
  );
}
