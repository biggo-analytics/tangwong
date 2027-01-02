import { LOAN_DAYS, LOAN_MAX, LOAN_NUDGE_MS, type LoanState, type LoanView, type Member } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { loadLoans, loanVisit, myLoans, putLoan } from '../lib/loans';
import { me, toast } from '../lib/store';
import { clock, day, fmt, randomKey } from '../lib/util';
import { ensurePerson } from '../world/people';
import { ConfirmButton, Portrait } from './common';

/** "5 นาที", "23 ชม." until an offer lapses. */
const timeLeft = (ms: number) =>
  ms < 3_600_000 ? `${Math.max(1, Math.ceil(ms / 60_000))} นาที` : `${Math.floor(ms / 3_600_000)} ชม.`;

const CLOSED: Record<Exclude<LoanState, 'offer' | 'active'>, string> = {
  paid: 'คืนครบแล้ว',
  declined: 'ไม่รับยืม',
  cancelled: 'ยกเลิกข้อเสนอ',
  expired: 'ไม่ได้ตอบ หมดเวลา',
  forgiven: 'ยกให้แล้ว',
};

/**
 * ยืมชิป (ADR 0020): offer chips to a member, answer offers, pay back, remind. Every rule is checked by the house's
 * bank; this only mirrors the obvious ones so mistakes show before a round trip.
 */
export function LoansPane(props: {
  houseId: string;
  members: Member[];
  /** My chips now (null while loading). */
  balance: number | null;
  /** Chips moved: refresh the balances on screen. */
  onMoved: () => void;
}) {
  const self = me.value!;
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState(100);
  const [days, setDays] = useState<number>(3);
  // one key per intent: a retry after a lost answer is the same offer or payment, never a second one; a changed
  // offer is a new intent with a new key
  const [offerKey, setOfferKey] = useState(randomKey);
  const edit =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setOfferKey(randomKey());
    };
  const [pay, setPay] = useState<Record<string, { amount: number; key: string }>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const visit = loanVisit();
    void loadLoans(props.houseId).catch((e) => {
      if (!visit.aborted) toast(errorText(e));
    });
  }, [props.houseId]);

  const cur = myLoans.value?.house === props.houseId ? myLoans.value : null;
  const list = cur?.list ?? null;
  const now = Date.now() + (cur?.skew ?? 0);
  const person = (uid: string) => props.members.find((m) => m.uid === uid);
  const nameOf = (uid: string) => person(uid)?.name ?? 'อดีตสมาชิก';

  const run = async (job: () => Promise<{ loan: LoanView; balance?: number }>, done: string, moved = false) => {
    const visit = loanVisit();
    setBusy(true);
    try {
      const r = await job();
      if (visit.aborted) return null;
      putLoan(props.houseId, r.loan);
      toast(done);
      if (moved) props.onMoved();
      return r.loan;
    } catch (err) {
      if (!visit.aborted) toast(errorText(err));
      return null;
    } finally {
      if (!visit.aborted) {
        setBusy(false);
        void loadLoans(props.houseId, true).catch(() => undefined);
      }
    }
  };

  const offer = async (e: Event) => {
    e.preventDefault();
    if (!to) return toast('เลือกคนที่จะให้ยืม');
    if (amount > LOAN_MAX) return toast(`ยืมได้ครั้งละไม่เกิน ${fmt(LOAN_MAX)} ชิป`);
    if (props.balance !== null && amount > props.balance) return toast(`ชิปไม่พอ คุณมี ${fmt(props.balance)} ชิป`);
    const ok = await run(
      () => api.offerLoan(props.houseId, to, amount, days, offerKey).then((loan) => ({ loan })),
      `เสนอให้ ${nameOf(to)} ยืม ${fmt(amount)} ชิปแล้ว รอเขากดรับ`,
    );
    if (ok) setOfferKey(randomKey());
  };

  const repay = async (l: LoanView) => {
    const left = l.amount - l.repaid;
    const p = pay[l.id] ?? { amount: left, key: randomKey() };
    // keep the key until this payment is confirmed, so pressing again after an error cannot pay twice
    setPay((all) => ({ ...all, [l.id]: p }));
    const n = Math.min(p.amount, left);
    if (props.balance !== null && n > props.balance) return toast(`ชิปไม่พอ คุณมี ${fmt(props.balance)} ชิป`);
    const done = await run(
      () => api.repayLoan(props.houseId, l.id, n, p.key),
      n >= left ? `คืน ${nameOf(l.lender)} ครบแล้ว` : `คืน ${fmt(n)} ชิปแล้ว เหลืออีก ${fmt(left - n)}`,
      true,
    );
    if (done) setPay(({ [l.id]: _gone, ...rest }) => rest);
  };
  const setPayAmount = (l: LoanView, value: number) =>
    setPay((all) => ({ ...all, [l.id]: { amount: value, key: all[l.id]?.key ?? randomKey() } }));

  const step = (l: LoanView, what: 'accept' | 'cancel' | 'nudge' | 'forgive', done: string) =>
    run(() => api.loanStep(props.houseId, l.id, what), done, what === 'accept');

  const offersIn = (list ?? []).filter((l) => l.state === 'offer' && l.borrower === self.uid);
  const borrowed = (list ?? []).filter((l) => l.state === 'active' && l.borrower === self.uid);
  const lent = (list ?? []).filter((l) => l.lender === self.uid && (l.state === 'active' || l.state === 'offer'));
  const closed = (list ?? []).filter((l) => l.state !== 'active' && l.state !== 'offer');
  const others = props.members.filter((m) => m.uid !== self.uid);
  const max = Math.max(1, Math.min(LOAN_MAX, props.balance ?? LOAN_MAX));

  const who = (uid: string) => {
    const m = person(uid);
    return m ? <Portrait pid={ensurePerson(m.uid, m.name, m.look)} /> : <span class="por" />;
  };
  const due = (l: LoanView) => (
    <>
      ครบกำหนด {day(l.due)} {clock(l.due)}
      {l.overdue && <em class="late">เลยกำหนด</em>}
    </>
  );

  return (
    <div class="bank loansp pad">
      {offersIn.length > 0 && (
        <section>
          <h4>รอคุณตอบ</h4>
          <ul class="loans">
            {offersIn.map((l) => (
              <li class="loan" key={l.id}>
                {who(l.lender)}
                <div class="loan-txt">
                  <b>
                    {nameOf(l.lender)} ให้ยืม {fmt(l.amount)} ชิป
                  </b>
                  <small>
                    คืนภายใน {l.days} วันหลังรับ · ตอบภายใน {timeLeft(l.expires - now)}
                  </small>
                </div>
                <div class="loan-act">
                  <button
                    type="button"
                    class="btn sm primary"
                    disabled={busy}
                    onClick={() => void step(l, 'accept', `รับยืม ${fmt(l.amount)} ชิปแล้ว`)}
                  >
                    รับยืม
                  </button>
                  <button
                    type="button"
                    class="btn sm"
                    disabled={busy}
                    onClick={() => void step(l, 'cancel', 'ไม่รับยืมแล้ว')}
                  >
                    ไม่รับ
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <form class="transfer loan-form" onSubmit={offer}>
        <h4>ให้เพื่อนยืมชิป</h4>
        <label>
          ให้
          <select value={to} onChange={(e) => edit(setTo)((e.target as HTMLSelectElement).value)}>
            <option value="">เลือกคน</option>
            {others.map((m) => (
              <option key={m.uid} value={m.uid}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          จำนวนชิป (มี {props.balance === null ? '…' : fmt(props.balance)})
          <input
            type="number"
            min={1}
            max={max}
            value={amount}
            onInput={(e) => edit(setAmount)(Math.max(1, Math.floor(Number((e.target as HTMLInputElement).value) || 1)))}
          />
        </label>
        <fieldset class="chipset">
          <legend>คืนภายใน</legend>
          {LOAN_DAYS.map((d) => (
            <button type="button" key={d} aria-pressed={days === d} onClick={() => edit(setDays)(d)}>
              {d} วัน
            </button>
          ))}
        </fieldset>
        <button class="btn primary" type="submit" disabled={busy || others.length === 0}>
          เสนอให้ยืม
        </button>
        <p class="fine">เพื่อนต้องกดรับก่อน ชิปจึงย้าย · ครั้งละไม่เกิน {fmt(LOAN_MAX)} ชิป · ไม่มีดอกเบี้ย</p>
      </form>

      {list === null && <p class="muted">กำลังโหลด…</p>}
      {list !== null && list.length === 0 && <p class="muted">ยังไม่มีรายการยืม</p>}

      {borrowed.length > 0 && (
        <section>
          <h4>ที่ฉันยืม</h4>
          <ul class="loans">
            {borrowed.map((l) => {
              const left = l.amount - l.repaid;
              const value = Math.min(pay[l.id]?.amount ?? left, left);
              return (
                <li class={`loan ${l.overdue ? 'late' : ''}`} key={l.id}>
                  {who(l.lender)}
                  <div class="loan-txt">
                    <b>
                      ยืม {nameOf(l.lender)} {fmt(l.amount)} · เหลือ {fmt(left)}
                    </b>
                    <small>
                      {due(l)}
                      {l.nudged > 0 && now - l.nudged < LOAN_NUDGE_MS && ' · เพื่อนฝากเตือนแล้ว'}
                    </small>
                  </div>
                  <form
                    class="loan-act"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void repay(l);
                    }}
                  >
                    <input
                      type="number"
                      min={1}
                      max={left}
                      value={value}
                      aria-label={`จำนวนที่คืน ${nameOf(l.lender)}`}
                      onInput={(e) =>
                        setPayAmount(
                          l,
                          Math.max(1, Math.min(left, Math.floor(Number((e.target as HTMLInputElement).value) || 1))),
                        )
                      }
                    />
                    <button type="submit" class="btn sm primary" disabled={busy}>
                      {value >= left ? 'คืนทั้งหมด' : 'คืน'}
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {lent.length > 0 && (
        <section>
          <h4>ที่ฉันให้ยืม</h4>
          <ul class="loans">
            {lent.map((l) => {
              const left = l.amount - l.repaid;
              const nudged = l.nudged > 0 && now - l.nudged < LOAN_NUDGE_MS;
              return (
                <li class={`loan ${l.overdue ? 'late' : ''}`} key={l.id}>
                  {who(l.borrower)}
                  {l.state === 'offer' ? (
                    <>
                      <div class="loan-txt">
                        <b>
                          เสนอให้ {nameOf(l.borrower)} ยืม {fmt(l.amount)} ชิป
                        </b>
                        <small>รอเขากดรับ · ภายใน {timeLeft(l.expires - now)}</small>
                      </div>
                      <div class="loan-act">
                        <button
                          type="button"
                          class="btn sm"
                          disabled={busy}
                          onClick={() => void step(l, 'cancel', 'ยกเลิกข้อเสนอแล้ว')}
                        >
                          ยกเลิก
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div class="loan-txt">
                        <b>
                          {nameOf(l.borrower)} ยืม {fmt(l.amount)} · เหลือ {fmt(left)}
                        </b>
                        <small>{due(l)}</small>
                      </div>
                      <div class="loan-act">
                        <button
                          type="button"
                          class="btn sm"
                          disabled={busy || nudged}
                          title="ส่งข้อความเตือนสุภาพ วันละครั้ง"
                          onClick={() => void step(l, 'nudge', `ฝากเตือน ${nameOf(l.borrower)} แล้ว`)}
                        >
                          {nudged ? 'ทวงแล้ววันนี้' : 'ทวง'}
                        </button>
                        <ConfirmButton
                          class="btn sm"
                          label="ยกให้"
                          confirm="ยืนยันไม่ต้องคืน"
                          onConfirm={() => void step(l, 'forgive', `ยก ${fmt(left)} ชิปให้ ${nameOf(l.borrower)} แล้ว`)}
                        />
                      </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {closed.length > 0 && (
        <section>
          <h4>ปิดแล้ว (7 วันล่าสุด)</h4>
          <ul class="history">
            {closed.map((l) => (
              <li key={l.id}>
                <span>
                  {l.lender === self.uid ? `ให้ ${nameOf(l.borrower)} ยืม` : `ยืม ${nameOf(l.lender)}`} ·{' '}
                  {CLOSED[l.state as keyof typeof CLOSED]}
                </span>
                <time>{day(l.done || l.at)}</time>
                <b>{fmt(l.amount)}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p class="fine">ยืมชิปไว้เล่นในกลุ่มเท่านั้น ผู้ยืมต้องกดรับเอง ชิปไม่มีมูลค่าเป็นเงิน</p>
    </div>
  );
}
