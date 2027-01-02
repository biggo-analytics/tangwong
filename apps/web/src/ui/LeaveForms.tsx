import type { LvReq, Member } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession, LeaveSpot } from '../lib/house';
import { toast } from '../lib/store';
import { clock } from '../lib/util';
import '../styles/leave.css';
import '../styles/leave-pages.css';
import { Modal } from './common';
import { LeaveAsk } from './LeaveAsk';
import { LeaveDetail } from './LeaveDetail';
import { Inbox, Mine } from './LeaveLists';
import { AdjPage, Away, CsvPage, HolImport, HolPage, WeekPage, YearPage } from './LeaveMore';
import { ERRORS } from './LeaveParts';
import { Flow, Rules } from './LeaveSetup';

// Leave requests (ADR 0043, ADR 0056): the window with its tabs. Asking for leave is in `LeaveAsk`, the lists of
// requests in `LeaveLists`, one request in `LeaveDetail`, and the settings in `LeaveSetup` and `LeaveMore`.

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
  const seen = useRef(err);
  // whoever has requests to answer sees those first
  const [tab, setTabRaw] = useState(house.lvBadge.value.wait ? 'inbox' : 'form');
  const [page, setPage] = useState('');
  /** The request that is open over the tab, and whether it is being changed. */
  const [req, setReq] = useState<number | null>(null);
  const [old, setOld] = useState<LvReq | null>(null);
  /** The day, and perhaps the time, that a new request is filled in with: it was picked in the calendar. */
  const [spot, setSpot] = useState<LeaveSpot>();
  const open = (id: number | null) => {
    setOld(null);
    setReq(id);
  };
  const edit = (r: LvReq) => {
    setReq(r.id);
    setOld(r);
  };
  const setTab = (t: string) => {
    setPage('');
    open(null);
    setTabRaw(t);
  };
  // a link from a mail can open the window before the house answers, and a new connection knows nothing of it
  const online = house.status.value === 'open';
  useEffect(() => {
    if (!online) return;
    house.send({ t: 'lv', action: { op: 'state' } });
    house.send({ t: 'lv', action: { op: 'read' } });
  }, [house, online]);
  // a notice, a push or a mail says what to show
  const goal = house.openLeave.value;
  useEffect(() => {
    if (goal === null) return;
    house.openLeave.value = null;
    if (typeof goal === 'number') return open(goal);
    setTab(typeof goal === 'string' ? goal : 'form');
    setSpot(typeof goal === 'string' ? undefined : goal);
  }, [goal]);
  useEffect(() => {
    if (err && err !== seen.current) toast(ERRORS[err.code] ?? 'ทำรายการนี้ไม่ได้', 3500);
    seen.current = err;
  }, [err]);
  const tabs: [string, string][] = [
    ['form', 'ขอลา'],
    ['mine', 'คำขอของฉัน'],
  ];
  const waits = st ? st.inbox.length + (st.undos?.length ?? 0) : 0;
  if (st?.can.approve) tabs.unshift(['inbox', waits ? `รออนุมัติ ${waits}` : 'รออนุมัติ']);
  if (st?.can.all || st?.can.approve) tabs.push(['away', 'ใครลาบ้าง']);
  if (st?.can.forms) tabs.push(['rules', 'กฎวันลา'], ['flow', 'ผู้อนุมัติ']);
  // "what waits for me" is asked for by a push, and somebody may have lost the right since
  const shown = tabs.some(([id]) => id === tab) ? tab : 'form';
  const cfg = st?.cfg;
  // the chosen tab scrolls into view, and a soft edge shows where more tabs wait on either side
  const bar = useRef<HTMLDivElement>(null);
  const edges = () => {
    const list = bar.current?.querySelector<HTMLElement>('[role=tablist]');
    if (!list || !bar.current) return;
    bar.current.toggleAttribute('data-l', list.scrollLeft > 8);
    bar.current.toggleAttribute('data-r', list.scrollLeft + list.clientWidth < list.scrollWidth - 8);
  };
  useEffect(() => {
    bar.current
      ?.querySelector('[role=tab][aria-selected=true]')
      ?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    edges();
    addEventListener('resize', edges);
    return () => removeEventListener('resize', edges);
  }, [shown, !st, tabs.length, req === null]);
  const back = () => setPage('');
  return (
    <Modal
      open
      onClose={onClose}
      icon="calendar"
      title={req === null ? 'ลางาน' : old ? 'แก้ไขใบลา' : 'ใบลา'}
      label="ลางาน"
      {...(req === null ? {} : { back: () => (old ? setOld(null) : open(null)) })}
      sheet
    >
      <div class="lv">
        {!st && <p class="lvempty">กำลังโหลด</p>}
        {st && req !== null && !old && (
          <LeaveDetail
            key={req}
            house={house}
            st={st}
            id={req}
            members={members}
            onOpen={open}
            onGone={() => open(null)}
            onEdit={edit}
          />
        )}
        {st && old && <LeaveAsk house={house} st={st} members={members} old={old} onDone={() => setOld(null)} />}
        {st && req === null && (
          <>
            <div class="lvtabbar" ref={bar}>
              <div class="tabs lvtabs" role="tablist" aria-label="ลางาน" onScroll={edges}>
                {tabs.map(([id, text]) => (
                  <button type="button" role="tab" aria-selected={shown === id} key={id} onClick={() => setTab(id)}>
                    {text}
                  </button>
                ))}
              </div>
            </div>
            {!cfg?.on && shown !== 'rules' && shown !== 'flow' && (
              <p class="lvnote">บ้านนี้ยังไม่เปิดใช้ฟอร์มลา{st.can.forms ? ' เปิดได้ที่แท็บ กฎวันลา' : ' ให้ผู้ดูแลเปิดก่อน'}</p>
            )}
            {shown === 'form' && cfg?.on && (
              <LeaveAsk
                key={spot && `${spot.day} ${spot.t1} ${spot.mins}`}
                house={house}
                st={st}
                members={members}
                spot={spot}
                onDone={() => {
                  setSpot(undefined);
                  setTab('mine');
                }}
              />
            )}
            {shown === 'mine' && <Mine house={house} st={st} onOpen={open} onEdit={edit} />}
            {shown === 'inbox' && <Inbox house={house} st={st} members={members} onOpen={open} />}
            {shown === 'away' && (
              <div class="lvp2">
                <Away house={house} st={st} members={members} />
              </div>
            )}
            {shown === 'rules' && !page && <Rules house={house} st={st} go={setPage} />}
            {shown === 'rules' && page && (
              <div class="lvp2">
                {page === 'week' && <WeekPage house={house} st={st} onBack={back} />}
                {page === 'year' && <YearPage house={house} st={st} onBack={back} />}
                {page === 'hol' && <HolPage house={house} st={st} onBack={back} onImport={() => setPage('holimp')} />}
                {page === 'holimp' && (
                  <HolImport
                    house={house}
                    st={st}
                    onBack={() => setPage('hol')}
                    onList={() => setPage('hol')}
                    onRules={back}
                  />
                )}
                {page === 'adj' && <AdjPage house={house} st={st} members={members} onBack={back} />}
                {page === 'csv' && st.can.all && <CsvPage house={house} st={st} members={members} onBack={back} />}
              </div>
            )}
            {shown === 'flow' && (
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
