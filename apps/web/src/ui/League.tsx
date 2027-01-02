import type { BankView, LeagueRow, Member } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { loadLoans, myLoans, offersFor } from '../lib/loans';
import { me, toast } from '../lib/store';
import { fmt, randomKey, signed } from '../lib/util';
import { ensurePerson } from '../world/people';
import { Icon, Modal, Portrait } from './common';
import { LoansPane } from './Loans';

interface Badge {
  id: string;
  name: string;
  desc: string;
  has: (r: LeagueRow) => boolean;
}
const BADGES: Badge[] = [
  { id: 'first', name: 'ล้อมวงครั้งแรก', desc: 'เล่นจบ 1 ตา', has: (r) => r.rounds >= 1 },
  { id: 'regular', name: 'ขาประจำ', desc: 'เล่นครบ 50 ตา', has: (r) => r.rounds >= 50 },
  { id: 'iron', name: 'ก้นเหล็ก', desc: 'เล่นครบ 200 ตา', has: (r) => r.rounds >= 200 },
  { id: 'winner', name: 'มือขึ้น', desc: 'ชนะ 10 ตา', has: (r) => r.wins >= 10 },
  { id: 'sian', name: 'เซียนใต้ถุน', desc: 'ชนะ 50 ตา', has: (r) => r.wins >= 50 },
  { id: 'big', name: 'เด้งแรง', desc: 'ได้ชิปตาเดียว 300 ขึ้นไป', has: (r) => r.best >= 300 },
  { id: 'rich', name: 'กระเป๋าตุง', desc: 'มีชิป 5,000 ขึ้นไป', has: (r) => r.balance >= 5000 },
  { id: 'tonight', name: 'คืนนี้ของฉัน', desc: 'ได้ชิปคืนนี้ 500 ขึ้นไป', has: (r) => r.today.net >= 500 },
];

/** Titles derived from play style, just for fun. */
function title(r: LeagueRow): string {
  if (r.rounds < 5) return 'มือใหม่หัดล้อมวง';
  const rate = r.wins / r.rounds;
  if (rate > 0.55) return 'เทพประจำบ้าน';
  if (r.best >= 300) return 'สายเด้ง';
  if (r.net < -500) return 'ใจถึงพึ่งได้';
  return 'ขาประจำใต้ถุน';
}

export function LeagueModal(props: {
  open: boolean;
  houseId: string;
  houseName: string;
  members: Member[];
  onClose: () => void;
  onChips: () => void;
}) {
  const self = me.value!;
  const [tab, setTab] = useState<'table' | 'badges' | 'tonight' | 'bank' | 'loans'>('table');
  const [rows, setRows] = useState<LeagueRow[] | null>(null);
  const [bank, setBank] = useState<BankView | null>(null);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState(100);
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    void api
      .league(props.houseId)
      .then(setRows)
      .catch((e) => toast(errorText(e)));
    void api
      .bank(props.houseId)
      .then(setBank)
      .catch(() => undefined);
  };
  useEffect(() => {
    if (!props.open) return;
    load();
    // a friend offered chips and waits for an answer: open on that
    void loadLoans(props.houseId)
      .then((list) => {
        if (myLoans.peek()?.list === list && offersFor(self.uid, list).length) setTab('loans');
      })
      .catch(() => undefined);
  }, [props.open]);
  // on a phone the tabs scroll sideways: keep the open one in sight (the loans tab can open by itself)
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabsRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [tab, props.open]);
  const loans = myLoans.value?.house === props.houseId ? myLoans.value.list : [];
  const waiting = offersFor(self.uid, loans).length;

  const salary = async () => {
    setBusy(true);
    try {
      await api.salary(props.houseId);
      toast('รับเงินเดือนวันนี้ 200 ชิปแล้ว');
      load();
      props.onChips();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const transfer = async (e: Event) => {
    e.preventDefault();
    if (!to) return toast('เลือกคนที่จะโอนให้');
    setBusy(true);
    try {
      await api.transfer(props.houseId, to, amount, randomKey(), memo.trim() || undefined);
      toast(`โอน ${fmt(amount)} ชิปแล้ว`);
      setMemo('');
      load();
      props.onChips();
    } catch (err) {
      toast(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const tonight = (rows ?? []).filter((r) => r.today.rounds > 0).sort((a, b) => b.today.net - a.today.net);
  return (
    <Modal
      panel
      open={props.open}
      onClose={props.onClose}
      icon="trophy"
      title={`ลีก${props.houseName}`}
      sub="นับเฉพาะชิปในเกม ไม่มีมูลค่าเป็นเงิน"
      size="md"
    >
      <div class="tabs btabs" role="tablist" ref={tabsRef}>
        {(
          [
            ['table', 'ตารางลีก'],
            ['tonight', 'สรุปคืนนี้'],
            ['badges', 'เหรียญและฉายา'],
            ['bank', 'ชิปของฉัน'],
            ['loans', 'ยืมชิป'],
          ] as const
        ).map(([k, label]) => (
          <button type="button" role="tab" key={k} aria-selected={tab === k} onClick={() => setTab(k)}>
            {label}
            {k === 'loans' && waiting > 0 && <span>{waiting}</span>}
          </button>
        ))}
      </div>
      {!rows && tab !== 'loans' && <p class="muted pad">กำลังโหลด…</p>}
      {rows && tab === 'table' && (
        <div class="ltwrap">
          <table class="ltable">
            <thead>
              <tr>
                <th>#</th>
                <th>ชื่อ</th>
                <th>ชิป</th>
                <th class="lt-wide">ตา</th>
                <th class="lt-wide">ชนะ</th>
                <th>ได้เสียรวม</th>
                <th class="lt-wide">มือเด็ด</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.uid} class={r.uid === self.uid ? 'me' : ''}>
                  <td class="lt-rank">{i + 1}</td>
                  <td>
                    <div class="lt-who">
                      <Portrait pid={ensurePerson(r.uid, r.name, r.look ?? self.look)} />
                      <span>
                        {r.uid === self.uid ? 'คุณ' : r.name}
                        <small>{title(r)}</small>
                        <small class="lt-sum">
                          {r.rounds} ตา · ชนะ {r.wins}
                          {r.bestLabel ? ` · ${r.bestLabel}` : ''}
                        </small>
                      </span>
                    </div>
                  </td>
                  <td class="num">{fmt(r.balance)}</td>
                  <td class="num lt-wide">{r.rounds}</td>
                  <td class="num lt-wide">{r.wins}</td>
                  <td class={`num ${r.net > 0 ? 'pos' : r.net < 0 ? 'neg' : ''}`}>{signed(r.net)}</td>
                  <td class="lt-wide">{r.bestLabel ? `${r.bestLabel} (${signed(r.best)})` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows && tab === 'tonight' && (
        <div class="night pad">
          {tonight.length === 0 ? (
            <p class="muted">คืนนี้ยังไม่มีใครเล่นจบสักตา</p>
          ) : (
            <ol class="night-list">
              {tonight.map((r, i) => (
                <li key={r.uid}>
                  <span class="rank">{i === 0 ? <Icon name="crown" /> : i + 1}</span>
                  <Portrait pid={ensurePerson(r.uid, r.name, r.look ?? self.look)} />
                  <b>{r.uid === self.uid ? 'คุณ' : r.name}</b>
                  <span>
                    {r.today.rounds} ตา · ชนะ {r.today.wins}
                  </span>
                  <b class={r.today.net >= 0 ? 'pos' : 'neg'}>{signed(r.today.net)}</b>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      {rows && tab === 'badges' && (
        <div class="achgrid pad">
          {BADGES.map((b) => {
            const holders = rows.filter(b.has);
            return (
              <div class={`ach ${holders.some((r) => r.uid === self.uid) ? 'got' : ''}`} key={b.id}>
                <Icon name="star" />
                <b>{b.name}</b>
                <small>{b.desc}</small>
                <span>
                  {holders.length ? holders.map((r) => (r.uid === self.uid ? 'คุณ' : r.name)).join(', ') : 'ยังไม่มีใครได้'}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {tab === 'bank' && (
        <div class="bank pad">
          <div class="bank-top">
            <div>
              <small>ชิปของคุณ</small>
              <b>{bank ? fmt(bank.balance) : '…'}</b>
            </div>
            <button
              type="button"
              class="btn gold"
              disabled={busy || !bank || bank.salaryToday}
              onClick={() => void salary()}
            >
              {bank?.salaryToday ? 'รับเงินเดือนวันนี้แล้ว' : 'รับเงินเดือนวันนี้ 200 ชิป'}
            </button>
          </div>
          <form class="transfer" onSubmit={transfer}>
            <h4>โอนชิปให้เพื่อนในบ้าน</h4>
            <label>
              ให้
              <select value={to} onChange={(e) => setTo((e.target as HTMLSelectElement).value)}>
                <option value="">เลือกคน</option>
                {props.members
                  .filter((m) => m.uid !== self.uid)
                  .map((m) => (
                    <option key={m.uid} value={m.uid}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              จำนวนชิป
              <input
                type="number"
                min={1}
                max={1_000_000}
                value={amount}
                onInput={(e) => setAmount(Math.max(1, Math.floor(Number((e.target as HTMLInputElement).value) || 1)))}
              />
            </label>
            <label>
              โน้ต
              <input
                value={memo}
                maxLength={80}
                placeholder="เช่น ค่าน้ำแข็ง"
                onInput={(e) => setMemo((e.target as HTMLInputElement).value)}
              />
            </label>
            <button class="btn primary" type="submit" disabled={busy}>
              โอนชิป
            </button>
          </form>
          <h4>รายการล่าสุด</h4>
          <ul class="history">
            {(bank?.history ?? []).map((h, i) => (
              <li key={`${h.tx}-${i}`}>
                <span>{describeTx(h.tx, h.amount)}</span>
                <time>{new Date(h.at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })}</time>
                <b class={h.amount >= 0 ? 'pos' : 'neg'}>{signed(h.amount)}</b>
              </li>
            ))}
          </ul>
          <p class="fine">ชิปใช้ในเกมเท่านั้น ไม่มีมูลค่าเป็นเงิน ซื้อหรือแลกเป็นเงินจริงไม่ได้</p>
        </div>
      )}
      {tab === 'loans' && (
        <LoansPane
          houseId={props.houseId}
          members={props.members}
          balance={bank?.balance ?? null}
          onMoved={() => {
            load();
            props.onChips();
          }}
        />
      )}
    </Modal>
  );
}

function describeTx(tx: string, amount: number): string {
  if (tx.startsWith('open:')) return 'ชิปเริ่มต้น';
  if (tx.startsWith('loan:')) return amount < 0 ? 'ให้เพื่อนยืมชิป' : 'ยืมชิปเพื่อน';
  if (tx.startsWith('rp:')) return amount < 0 ? 'คืนชิปที่ยืม' : 'ได้ชิปที่ให้ยืมคืน';
  if (tx.startsWith('salary:')) return 'เงินเดือนรายวัน';
  if (tx.startsWith('buyin:')) return 'นั่งวง (ชิปขึ้นโต๊ะ)';
  if (tx.startsWith('cashout:')) return 'ลุกจากวง (ชิปกลับกระเป๋า)';
  if (tx.startsWith('tr:')) return 'โอนชิป';
  return 'รายการชิป';
}
