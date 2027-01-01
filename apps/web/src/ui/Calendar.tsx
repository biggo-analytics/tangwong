import { MEET_ZONE } from '@tangwong/meeting';
import type { CalCfg, CalDraft, CalEntry, CalItem, CalScope, CalViewName, Member } from '@tangwong/protocol';
import { roomZone } from '@tangwong/protocol';
import { CAL_VIEWS } from '@tangwong/protocol/calendar';
import { calDay, calHours } from '@tangwong/protocol/calendar-words';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { lazyScreen } from '../lib/lazy-screen';
import { toast } from '../lib/store';
import { useVisibleTick } from '../lib/visible-tick';
import '../styles/calendar.css';
import { agenda, loadAgenda } from './calendar/agenda';
import type { OnEntry } from './calendar/Bits';
import { Detail, ScopeAsk, type Ways } from './calendar/Detail';
import { act, carried, draftOf, entryOf, openItem, type Spot } from './calendar/data';
import { useView } from './calendar/days';
import { Hours } from './calendar/Hours';
import { List } from './calendar/List';
import { keyOf, look, rangeOf, setLook, shows, step, titleOf, touches, VIEW_NAMES } from './calendar/look';
import { DayList, Dots, Month } from './calendar/Month';
import { type Anchor, anchorOf, Pop, useSize } from './calendar/Pop';
import { Side } from './calendar/Side';
import { Icon, Modal } from './common';
import { longDay, weekOf } from './tasks/views/dates';

/*
 * The calendar of the house (ADR 0057): what has a date in the house, in one place and the same for everybody. This is
 * the frame: which days, which view, and the windows over it. The forms are a file of their own.
 */

const CalendarForm = lazyScreen(
  'ฟอร์มนัด',
  () => import('./CalendarForm').then((m) => m.CalendarForm),
  (p) => p.onClose(),
);
const CalendarTools = lazyScreen(
  'ตั้งค่าปฏิทิน',
  () => import('./CalendarForm').then((m) => m.CalendarTools),
  (p) => p.onClose(),
);

/** Below this a week has no room for its days, and above the other one the side column stands open. */
const NARROW = 720;
const WIDE = 1040;
const HOUSE: CalCfg = { leave: 'away', open: 540, close: 1080, view: 'month' };
const WEEK = [1, 2, 3, 4, 5];

type Small = { k: 'entry'; e: CalEntry; at: Anchor } | { k: 'day'; day: string; at: Anchor } | { k: 'side' };
type Big =
  | { k: 'form'; draft: CalDraft; item?: CalItem; scope: CalScope; find?: boolean }
  | { k: 'scope'; title: string; danger?: boolean; done: (scope: CalScope) => void }
  | { k: 'tools' };

export function Calendar(
  p: { house: HouseSession; members: Member[]; openTab: (tab: string) => void; onClose: () => void } & Ways,
) {
  const { house } = p;
  useVisibleTick(60_000);
  const clock = new Date(house.serverNow() + 7 * 3_600_000).toISOString();
  const now = clock.slice(0, 10);
  const minute = Number(clock.slice(11, 13)) * 60 + Number(clock.slice(14, 16));

  const [day, setDay] = useState(now);
  const [width, setWidth] = useState(0);
  const root = useSize<HTMLDivElement>(setWidth);
  const narrow = width > 0 && width < NARROW;
  const wide = width >= WIDE;
  const [cfg, setCfg] = useState(HOUSE);
  const chosen = look.value.view ?? cfg.view;
  const kind = narrow && chosen === 'week' ? 'day' : chosen;
  const [from, to] = rangeOf(kind, day);
  const { view, failed, again } = useView(house, from, to);
  useEffect(() => {
    if (view) setCfg(view.cfg);
  }, [view]);
  useEffect(loadAgenda, []);
  // whoever comes back from Trello, or from another window, sees what was changed there
  useEffect(() => {
    const back = () => document.hidden || again();
    addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, []);

  const [small, setSmall] = useState<Small | null>(null);
  const [big, setBig] = useState<Big | null>(null);
  /** An entry that was carried stands at its new place before the house has answered. */
  const [put, setPut] = useState<{ key: string; to: Spot } | null>(null);
  useEffect(() => setPut(null), [view]);

  const rooms = useMemo(
    () =>
      new Map([
        ...(house.map.value === 'v1' ? [[MEET_ZONE, 'ห้องประชุม'] as const] : []),
        ...house.layout.value.rooms.filter((r) => r.meet).map((r) => [roomZone(r.id), r.name] as const),
      ]),
    [house.map.value, house.layout.value],
  );
  const all = useMemo(
    () =>
      (view?.rows ?? []).map((e) => {
        // what a team has says whose it is, like a card says its board
        const room = e.board ? undefined : e.team && rooms.get(e.team);
        return { ...e, ...(room && { board: room }), ...(put?.key === keyOf(e) && put.to) };
      }),
    [view, put, rooms],
  );
  const rows = useMemo(() => all.filter((e) => shows(e, look.value)), [all, look.value]);
  const off = useMemo(() => new Map(all.filter((e) => e.k === 'holiday').map((e) => [e.day, e.title])), [all]);
  const week = view?.week ?? WEEK;

  const mayMove = (e: CalEntry) => (e.k === 'meet' || e.k === 'day') && (e.uid === house.uid || house.can('board'));
  const onEntry: OnEntry = (e, at) => setSmall({ k: 'entry', e, at });
  const show = (to: string, as?: CalViewName) => {
    setDay(to);
    if (as) setLook({ view: as });
    setSmall(null);
  };

  // ── an appointment that a link, a reminder or the bell opened ──
  const link = house.openCal.value;
  const online = house.status.value === 'open';
  useEffect(() => {
    if (!link || (link.id && !online)) return;
    house.openCal.value = null;
    if (!link.id) return show(now);
    void openItem(house, link.id, link.own).then((item) => {
      if (!item) return;
      const e = entryOf(item);
      setDay(e.day);
      setSmall({ k: 'entry', e, at: null });
    });
  }, [link, online]);

  // ── making and changing ──
  const add = (at: Spot = { day }) => {
    // today from the next half hour on, but not before the house opens
    const next = at.day === now ? Math.min(Math.ceil((minute + 1) / 30) * 30, 1380) : 0;
    const t1 = at.t1 ?? Math.max(next, cfg.open);
    setSmall(null);
    setBig({ k: 'form', scope: 'all', draft: { kind: 'meet', title: '', day: at.day, t1, mins: at.mins ?? 60 } });
  };
  const leave = house.lvBadge.value.on ? (at: Spot) => p.openLeave(at) : undefined;
  const ask = (item: CalItem, title: string, then: (scope: CalScope) => void, danger?: boolean) => {
    setSmall(null);
    if (!item.rule) return then('all');
    setBig({
      k: 'scope',
      title,
      danger,
      done: (scope) => {
        setBig(null);
        then(scope);
      },
    });
  };
  const edit = (item: CalItem) =>
    ask(item, 'แก้ไขครั้งไหน', (scope) => setBig({ k: 'form', item, scope, draft: draftOf(item, scope) }));
  const remove = (item: CalItem) =>
    ask(
      item,
      'ลบครั้งไหน',
      async (scope) => {
        const own = item.one && { own: item.one.own };
        if (await act(house, { op: 'del', id: item.id, scope, ...own })) toast(`ลบ “${item.title}” แล้ว`);
      },
      true,
    );
  const move = async (e: CalEntry, spot: Spot) => {
    setPut({ key: keyOf(e), to: spot });
    const item = await openItem(house, Number(e.id), e.own);
    if (!item) return setPut(null);
    ask(item, 'ย้ายครั้งไหน', async (scope) => {
      const own = e.own && { own: e.own };
      const draft = carried(item, scope, e.day, spot);
      if (!(await act(house, { op: 'edit', id: item.id, scope, ...own, ...draft }))) return setPut(null);
      const time = draft.t1 === undefined ? '' : ` ${calHours(draft.t1, draft.mins ?? 0)}`;
      toast(`ย้าย “${item.title}” ไป ${calDay(spot.day)}${time} แล้ว`);
    });
  };

  // ── keys, for whoever comes back to it all day ──
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keys.current = (e) => {
    const typing = (e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable]');
    if (small || big || typing || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    const does: Record<string, () => void> = {
      KeyT: () => show(now),
      KeyJ: () => show(step(kind, day, 1)),
      KeyK: () => show(step(kind, day, -1)),
      KeyC: () => add(),
      KeyM: () => setLook({ view: 'month' }),
      KeyW: () => setLook({ view: 'week' }),
      KeyD: () => setLook({ view: 'day' }),
      KeyA: () => setLook({ view: 'list' }),
    };
    // by the place of the key, which is the same on a Thai keyboard
    const does1 = does[e.code];
    if (!does1) return;
    e.preventDefault();
    does1();
  };
  useEffect(() => {
    const press = (e: KeyboardEvent) => keys.current(e);
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, []);

  const grid = { rows, day, now, off, week, onDay: setDay, onEntry, mayMove, onMove: move };
  const list = (
    <List
      rows={rows}
      from={from}
      to={to}
      now={now}
      onEntry={onEntry}
      onDay={(d) => show(d, 'day')}
      onMore={() => setDay(step('list', day, 1))}
    />
  );
  const byHour = (days: string[]) =>
    agenda.value ? (
      <Hours
        key={days.length}
        {...grid}
        onDay={(d) => show(d, 'day')}
        days={days}
        cfg={cfg}
        agenda={agenda.value}
        minute={minute}
        onFree={add}
      />
    ) : agenda.value === null ? (
      <List
        rows={rows.filter((e) => days.some((d) => touches(e, d)))}
        from={days[0]!}
        to={days.at(-1)!}
        now={now}
        onEntry={onEntry}
        onDay={setDay}
      />
    ) : null;
  const hidden = all.length - rows.length;
  const side = (
    <Side
      {...{ rows: all, day, now, off, week, onEntry }}
      onDay={(d) => show(d)}
      onFind={() => {
        add();
        setBig((b) => (b?.k === 'form' ? { ...b, find: true } : b));
      }}
      onTools={() => {
        setSmall(null);
        setBig({ k: 'tools' });
      }}
    />
  );

  return (
    <>
      <Modal panel open title="ปฏิทิน" icon="calendar" onClose={p.onClose}>
        <div class={`cal${narrow ? ' narrow' : ''}`} ref={root}>
          <div class="cal-head">
            <button type="button" class="btn sm cal-today" title="วันนี้ (T)" onClick={() => show(now)}>
              วันนี้
            </button>
            <button
              type="button"
              class="icon-btn flip"
              aria-label="ก่อนหน้า"
              title="ก่อนหน้า (K)"
              onClick={() => show(step(kind, day, -1))}
            >
              <Icon name="chev" />
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="ถัดไป"
              title="ถัดไป (J)"
              onClick={() => show(step(kind, day, 1))}
            >
              <Icon name="chev" />
            </button>
            <h3 aria-live="polite">{titleOf(kind, day)}</h3>
            {!wide && (
              <button
                type="button"
                class="icon-btn"
                aria-label="ตัวกรองและเครื่องมือ"
                aria-haspopup="dialog"
                onClick={() => setSmall({ k: 'side' })}
              >
                <Icon name="sliders" />
                {hidden > 0 && <i class="cal-flag" />}
              </button>
            )}
            <div class="tabs" role="tablist" aria-label="มุมมอง">
              {CAL_VIEWS.filter((v) => !narrow || v !== 'week').map((v) => (
                <button
                  type="button"
                  role="tab"
                  key={v}
                  aria-selected={v === kind}
                  tabIndex={v === kind ? 0 : -1}
                  onClick={() => setLook({ view: v })}
                >
                  {VIEW_NAMES[v]}
                </button>
              ))}
            </div>
            <button type="button" class="btn primary sm cal-add" title="นัดใหม่ (C)" onClick={() => add()}>
              <Icon name="plus" />
              นัดใหม่
            </button>
          </div>
          <div class="cal-main">
            {wide && <aside>{side}</aside>}
            <div class={`cal-view ${kind}`} aria-busy={!view && !failed}>
              {failed && (
                <div class="cal-fail" role="alert">
                  <p>ยังโหลดปฏิทินไม่ได้</p>
                  <button type="button" class="btn sm" onClick={again}>
                    ลองใหม่
                  </button>
                </div>
              )}
              {!view && !failed && <i class="cal-load" />}
              {kind === 'month' ? (
                narrow ? (
                  <Dots {...grid} list onAdd={add} onLeave={leave} />
                ) : (
                  <Month {...grid} onOpenDay={(d, at) => setSmall({ k: 'day', day: d, at })} />
                )
              ) : kind === 'list' ? (
                view && list
              ) : (
                <>
                  {narrow && <Dots {...grid} weeks={[weekOf(day)]} />}
                  {byHour(kind === 'week' ? weekOf(day) : [day])}
                </>
              )}
              {(hidden > 0 || view?.cut) && (
                <p class="cal-hid">
                  {view?.cut && 'มีรายการมากกว่าที่แสดงได้ ดูช่วงที่สั้นลงเพื่อเห็นครบ '}
                  {hidden > 0 && (
                    <>
                      ซ่อนอยู่ {hidden} รายการ{' '}
                      <button type="button" class="lnk" onClick={() => setLook({ off: [], mine: false })}>
                        แสดงทั้งหมด
                      </button>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
          {small?.k === 'entry' && (
            <Detail
              key={keyOf(small.e)}
              house={house}
              e={small.e}
              at={small.at}
              sheet={narrow}
              rows={all}
              members={p.members}
              rooms={rooms}
              go={p.go}
              openTab={p.openTab}
              openLeave={p.openLeave}
              enter={p.enter}
              onEdit={edit}
              onDelete={remove}
              onCopy={(item) => {
                setSmall(null);
                setBig({ k: 'form', scope: 'all', draft: draftOf(item, 'all') });
              }}
              onClose={() => setSmall(null)}
            />
          )}
          {small?.k === 'day' && (
            <Pop
              key={small.day}
              at={small.at}
              sheet={narrow}
              label={longDay(small.day, now)}
              class="cal-daypop"
              onClose={() => setSmall(null)}
            >
              <DayList day={small.day} now={now} rows={rows.filter((e) => touches(e, small.day))} onEntry={onEntry} />
              <footer>
                <button type="button" class="btn sm" onClick={() => show(small.day, 'day')}>
                  ดูทั้งวัน
                </button>
                {leave && (
                  <button type="button" class="btn sm" onClick={() => leave({ day: small.day })}>
                    <Icon name="coffee" />
                    ขอลา
                  </button>
                )}
                <button type="button" class="btn primary sm" onClick={() => add({ day: small.day })}>
                  <Icon name="plus" />
                  นัดใหม่
                </button>
              </footer>
            </Pop>
          )}
          {small?.k === 'side' && (
            <Pop
              at={anchorOf(root.current!)}
              sheet={narrow}
              label="ตัวกรองและเครื่องมือ"
              class="cal-sidepop"
              onClose={() => setSmall(null)}
            >
              {side}
            </Pop>
          )}
        </div>
      </Modal>
      {big?.k === 'scope' && (
        <ScopeAsk
          title={big.title}
          danger={big.danger}
          onPick={big.done}
          onClose={() => {
            setBig(null);
            setPut(null);
          }}
        />
      )}
      {big?.k === 'form' && (
        <CalendarForm
          house={house}
          members={p.members}
          rooms={rooms}
          draft={big.draft}
          item={big.item}
          scope={big.scope}
          find={big.find}
          now={now}
          onLeave={leave}
          onClose={() => setBig(null)}
          onDone={(on) => {
            setBig(null);
            if (on) setDay(on);
          }}
        />
      )}
      {big?.k === 'tools' && <CalendarTools house={house} onClose={() => setBig(null)} />}
    </>
  );
}
