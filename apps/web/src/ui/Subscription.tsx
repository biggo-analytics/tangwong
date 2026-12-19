import {
  ADDONS,
  type Addon,
  addonsFor,
  type Offer,
  PLAN_IDS,
  PLANS,
  type Quote,
  quote,
  type SubscriptionEvent,
  type SubscriptionRequest,
  type SubscriptionView,
  TRIAL_DAYS,
} from '@tangwong/protocol/plans';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ApiError, api } from '../lib/api';
import { language, t } from '../lib/i18n';
import { useVisibleTick } from '../lib/visible-tick';
import { ConfirmButton, Icon, Modal } from './common';
import { addonDescription, addonName, baht, offerName, period } from './plan-copy';
import '../styles/subscription.css';

const MB = 1_000_000;
const DAY = 86_400_000;
const lite: Offer = { plan: 'lite', cycle: 'month', addons: [] };
type Usage = SubscriptionView['usage'];
type Send = (input: SubscriptionRequest) => void;

const dates = (locale: string) =>
  new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Bangkok',
    dateStyle: 'medium',
    timeStyle: 'short',
  });
const format = { th: dates('th-TH'), en: dates('en-GB') };
const date = (at: number) => format[language.value].format(at);
const price = (offer: Quote) => `${baht(offer.total)}/${period(offer.cycle)}`;

function validView(view: SubscriptionView) {
  const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
  const timestamp = (n: number) => count(n) && Number.isFinite(new Date(n).getTime());
  const validQuote = (q: Quote) =>
    q &&
    Array.isArray(q.addons) &&
    quote(q) &&
    [q.members, q.rooms, q.storageMB, q.minutes, q.regular, q.total].every(count);
  const { usage, current, next, pending, history, until } = view;
  return (
    typeof view.managed === 'boolean' &&
    typeof view.trial === 'boolean' &&
    typeof view.trialAvailable === 'boolean' &&
    count(view.revision) &&
    (view.introLeft === undefined || count(view.introLeft)) &&
    validQuote(current) &&
    (until === undefined || timestamp(until)) &&
    usage &&
    [usage.members, usage.rooms, usage.bytes, usage.seconds].every(count) &&
    (!pending ||
      (typeof pending.id === 'string' && pending.id && validQuote(pending.offer) && timestamp(pending.at))) &&
    (!next || (validQuote(next.offer) && timestamp(next.from) && timestamp(next.until))) &&
    Array.isArray(history) &&
    history.every(
      (e) =>
        e &&
        ['enroll', 'trial', 'request', 'cancel', 'approve', 'decline'].includes(e.kind) &&
        timestamp(e.at) &&
        validQuote(e.offer) &&
        (e.pricePaid === undefined || count(e.pricePaid)) &&
        (e.until === undefined || timestamp(e.until)),
    )
  );
}

function errorMessage(code: string) {
  switch (code) {
    case 'owner_only':
    case 'not_allowed':
    case 'no_session':
    case 'expired':
      return t('เฉพาะเจ้าของบ้านที่ลงชื่อเข้าใช้เท่านั้น', 'Sign in as the owner.');
    case 'plan_conflict':
    case 'plan_pending':
      return t('ข้อมูลแพ็กเกจเปลี่ยนแล้ว', 'This plan has changed.');
    case 'plan_over_limit':
      return t('การใช้งานเกินแพ็กเกจที่เลือก', 'Current usage exceeds this plan.');
    case 'invalid_plan':
    case 'plan_unavailable':
      return t('บ้านนี้ยังใช้ตัวเลือกนี้ไม่ได้', 'Option unavailable.');
    default:
      return t('ตรวจสอบสถานะไม่ได้', 'Could not verify status.');
  }
}

export function Subscription({ house, close }: { house: string; close: () => void }) {
  return (
    <Modal
      open
      icon="cards"
      onClose={close}
      title={t('แพ็กเกจของบ้าน', 'House plan')}
      size="md"
      sub={t('เฉพาะเจ้าของบ้าน · เวลาไทย', 'Owner only · Bangkok time')}
    >
      <PlanPanel key={house} house={house} />
    </Modal>
  );
}

// One owner request at a time. Discard the whole view on a house switch or a failed permission check.
function PlanPanel({ house }: { house: string }) {
  const [view, setView] = useState<SubscriptionView>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [editing, setEditing] = useState(false);
  const active = useRef<AbortController | undefined>(undefined);
  const panel = useRef<HTMLDivElement>(null);
  const load = useCallback(
    async (input?: SubscriptionRequest) => {
      if (active.current) return;
      const controller = new AbortController();
      active.current = controller;
      setBusy(true);
      setError('');
      try {
        const result = await api.subscription(house, controller.signal, input);
        if (controller.signal.aborted) return;
        if (!validView(result)) throw new ApiError(200, 'invalid_response');
        setView(result);
      } catch (err) {
        if (controller.signal.aborted) return;
        setView(undefined);
        setError(err instanceof ApiError ? err.code : 'unknown');
      } finally {
        if (!controller.signal.aborted) {
          active.current = undefined;
          setEditing(false);
          setBusy(false);
        }
      }
    },
    [house],
  );
  useEffect(() => {
    void load();
    return () => {
      active.current?.abort();
      active.current = undefined;
    };
  }, [load]);
  useLayoutEffect(() => {
    if (busy) return;
    const dialog = panel.current?.closest('[role="dialog"]');
    if (dialog) dialog.scrollTop = 0;
    panel.current?.focus({ preventScroll: true });
  }, [editing, busy]);
  useVisibleTick(view?.until ? 60_000 : null);
  const expired = view?.until !== undefined && view.until <= Date.now();
  return (
    <div ref={panel} class="subscription" tabIndex={-1} aria-busy={busy} lang={language.value}>
      {error && <p role="alert">{errorMessage(error)}</p>}
      {expired && <p role="status">{t('ครบรอบแพ็กเกจแล้ว', 'Term ended.')}</p>}
      {(error || expired) && (
        <button class="btn" type="button" disabled={busy} onClick={() => load()}>
          {t('โหลดข้อมูลล่าสุด', 'Reload status')}
        </button>
      )}
      {busy && <p role="status">{t('กำลังตรวจสอบแพ็กเกจ…', 'Checking house plan…')}</p>}
      {view &&
        !expired &&
        (editing ? (
          <Store view={view} busy={busy} send={load} back={() => setEditing(false)} />
        ) : (
          <Overview view={view} busy={busy} send={load} refresh={() => load()} edit={() => setEditing(true)} />
        ))}
      <footer>
        <a href="/pricing" target="_blank" rel="noreferrer">
          {t('เทียบแพ็กเกจทั้งหมด', 'Compare all plans')}
        </a>
        {view?.managed && (
          <a href="/pricing#enterprise" target="_blank" rel="noreferrer">
            {t(
              `เกิน ${PLANS.business.members} คน ขอใบเสนอราคา`,
              `Over ${PLANS.business.members} members? Request a quote`,
            )}
          </a>
        )}
      </footer>
    </div>
  );
}

function limits(usage: Usage, capacity: Pick<Quote, 'members' | 'rooms' | 'storageMB'>) {
  const blocked = [];
  if (usage.members > capacity.members) blocked.push(t('สมาชิก', 'members'));
  if (usage.rooms > capacity.rooms) blocked.push(t('ห้องโครงการ', 'project rooms'));
  if (usage.bytes > capacity.storageMB * MB) blocked.push(t('พื้นที่ไฟล์', 'file storage'));
  return blocked.join(', ');
}

function UsageGrid({ usage, current }: { usage: Usage; current: Quote }) {
  const measures = [
    { icon: 'friends', label: t('สมาชิก', 'Members'), used: usage.members, cap: current.members },
    { icon: 'list', label: t('ห้องโครงการ', 'Project rooms'), used: usage.rooms, cap: current.rooms },
    { icon: 'clip', label: t('ไฟล์ (MB)', 'Files (MB)'), used: usage.bytes / MB, cap: current.storageMB },
    {
      icon: 'mic',
      label: t('ถอดเสียง (นาที/เดือน)', 'Transcription (min/month)'),
      used: usage.seconds / 60,
      cap: current.minutes,
    },
  ];
  return (
    <div class="sub-usage">
      {measures.map(({ icon, label, used, cap }) => {
        const level = cap ? used / cap : 0;
        const warning =
          level > 1
            ? t('เกินสิทธิ์', 'Over limit')
            : level === 1
              ? t('เต็มแล้ว', 'At limit')
              : level >= 0.8
                ? t('ใกล้เต็ม', 'Almost full')
                : '';
        return (
          <div key={icon} class="sub-card" data-warn={!!warning}>
            <p>
              <Icon name={icon} /> {label}
            </p>
            {cap ? (
              <>
                <strong>
                  {used > 0 && used < 0.01 ? '<0.01' : used.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                </strong>{' '}
                / {cap.toLocaleString('en-US')}
                <div class="sub-bar" aria-hidden="true">
                  <span style={{ width: `${Math.min(level * 100, 100)}%` }} />
                </div>
                {warning && <b>{warning}</b>}
              </>
            ) : (
              <b>{t('ไม่รวมในแพ็กเกจ', 'Not included')}</b>
            )}
          </div>
        );
      })}
    </div>
  );
}

type Actions = { view: SubscriptionView; busy: boolean; send: Send };

function Overview({ view, busy, send, refresh, edit }: Actions & { refresh: () => void; edit: () => void }) {
  if (!view.managed)
    return (
      <section class="sub-card sub-banner">
        <h3>{t('สิทธิ์เดิม · Full Option', 'Full Option · Existing house')}</h3>
        <p>
          {t(
            'ทุกห้องเลือกใช้เครื่องมือได้ครบตามสิทธิ์และการตั้งค่าเดิม ไม่ต้องซื้อแพ็กเกจหรือต่ออายุ',
            'All tools remain available in every room. Existing permissions and settings stay in place. No purchase or renewal needed.',
          )}
        </p>
      </section>
    );
  const { current, trial, until, usage, next, pending, revision } = view;
  const days = until && Math.ceil((until - Date.now()) / DAY);
  const trialBlocked = limits(usage, PLANS.lite);
  const free = current.plan === 'free';
  return (
    <>
      <section class="sub-card sub-banner">
        <div class="sub-row">
          <div>
            <p>{trial ? t('กำลังทดลองฟรี', 'Free trial') : t('แพ็กเกจปัจจุบัน', 'Current plan')}</p>
            <h3>{offerName(current)}</h3>
          </div>
          {!trial && !free && <b>{price(current)}</b>}
        </div>
        {until && (
          <p>
            {t('สิ้นสุด', 'Ends')} {date(until)}
          </p>
        )}
        {days && days <= 7 && !next && (
          <b class="sub-alert">{t(`เหลือไม่เกิน ${days} วัน`, `${days} day${days === 1 ? '' : 's'} or less remaining`)}</b>
        )}
        {until && !next && (
          <p>
            {t(
              'ถ้าไม่ได้ต่ออายุจะกลับไปใช้ Free ไม่มีการตัดเงินอัตโนมัติ',
              'Without renewal this house returns to Free. No automatic charges.',
            )}
          </p>
        )}
        {!pending && !next && (
          <button type="button" class="btn primary" disabled={busy} onClick={edit}>
            {free || trial
              ? t('เลือกแพ็กเกจและส่วนเสริม', 'Choose plan and add-ons')
              : t('ต่ออายุหรือเปลี่ยนแพ็กเกจ', 'Renew or change plan')}
          </button>
        )}
      </section>
      {next && (
        <section class="sub-card sub-approved">
          <h3>{t('อนุมัติรอบถัดไปแล้ว', 'Next term approved')}</h3>
          <b>
            {offerName(next.offer)} · {baht(next.offer.total)}
          </b>
          <p>
            {date(next.from)} – {date(next.until)}
          </p>
        </section>
      )}
      {pending && (
        <section class="sub-card">
          <div class="sub-row">
            <div>
              <h3>{t('รอผู้ดูแลระบบอนุมัติ', 'Awaiting approval')}</h3>
              <b>
                {offerName(pending.offer)} · {price(pending.offer)}
              </b>
              <p>
                {t('ส่งคำขอเมื่อ', 'Requested')} {date(pending.at)}
              </p>
            </div>
            <ConfirmButton
              key={pending.id}
              disabled={busy}
              class="btn"
              label={t('ยกเลิกคำขอ', 'Cancel request')}
              confirm={t('ยืนยันยกเลิกคำขอ', 'Confirm cancellation')}
              onConfirm={() => send({ action: 'cancel', revision })}
            />
          </div>
          <p>{t('ยกเลิกคำขอได้โดยสิทธิ์เดิมยังอยู่', 'Cancellation keeps your current plan.')}</p>
        </section>
      )}
      <div class="sub-row">
        <h3>{t('การใช้งานทั้งบ้าน', 'House usage')}</h3>
        <button type="button" class="btn sm" disabled={busy} onClick={refresh}>
          {t('อัปเดตข้อมูล', 'Refresh status')}
        </button>
      </div>
      <UsageGrid usage={usage} current={current} />
      {!pending && !next && free && view.trialAvailable && (
        <section class="sub-card sub-row">
          <div>
            <h3>{t(`ทดลอง Lite ฟรี ${TRIAL_DAYS} วัน`, `Try Lite free for ${TRIAL_DAYS} days`)}</h3>
            <p>{t('ครั้งเดียวต่อบ้าน จากนั้นกลับไปใช้ Free', 'Once per house, then back to Free.')}</p>
            {trialBlocked && (
              <p class="sub-alert">
                {t(`การใช้งานเกิน Lite ในส่วน${trialBlocked}`, `Above Lite limits for ${trialBlocked}.`)}
              </p>
            )}
          </div>
          <ConfirmButton
            class="btn"
            disabled={busy || !!trialBlocked}
            label={t('เริ่มทดลอง Lite', 'Start Lite trial')}
            confirm={t('ยืนยันเริ่มทดลอง', 'Confirm trial')}
            onConfirm={() => send({ action: 'trial', revision })}
          />
        </section>
      )}
      <details class="sub-card">
        <summary>
          {t('ประวัติแพ็กเกจ', 'Plan history')} ({view.history.length})
        </summary>
        {view.history.length === 0 && <p>{t('ยังไม่มีประวัติ', 'No history yet.')}</p>}
        {view.history.map((item) => (
          <HistoryEntry key={`${item.at}-${item.kind}`} item={item} />
        ))}
      </details>
    </>
  );
}

function HistoryEntry({ item }: { item: SubscriptionEvent }) {
  const labels = {
    enroll: t('เริ่มใช้แพ็กเกจ', 'Enrolled'),
    trial: t('เริ่มทดลอง', 'Trial started'),
    request: t('ส่งคำขอ', 'Requested'),
    cancel: t('ยกเลิกคำขอ', 'Cancelled'),
    approve: t('อนุมัติแล้ว', 'Approved'),
    decline: t('ไม่อนุมัติ', 'Declined'),
  };
  return (
    <div class="sub-row sub-event">
      <div>
        <b>
          {labels[item.kind]} · {offerName(item.offer)}
        </b>
        {item.pricePaid !== undefined && (
          <p>
            {t('ยอดที่ยืนยัน', 'Confirmed amount')} {baht(item.pricePaid)}
          </p>
        )}
        {item.until && (
          <p>
            {t('สิ้นสุด', 'Ends')} {date(item.until)}
          </p>
        )}
      </div>
      <time dateTime={new Date(item.at).toISOString()}>{date(item.at)}</time>
    </div>
  );
}

function Store({ view, busy, send, back }: Actions & { back: () => void }) {
  const { current, usage, revision, trial } = view;
  const [offer, setOffer] = useState<Offer>(() =>
    current.plan === 'free' ? lite : { plan: current.plan, cycle: current.cycle, addons: current.addons },
  );
  const { plan, cycle, addons } = offer;
  const options = addonsFor(plan);
  const chosen = quote(offer, !!view.introLeft);
  if (!chosen)
    return (
      <button class="btn" type="button" onClick={back}>
        {t('กลับไปดูแพ็กเกจ', 'Back to plan')}
      </button>
    );
  const blocked = limits(usage, chosen);
  const annual = cycle === 'year';
  function toggle(id: Addon) {
    setOffer({ ...offer, addons: addons.includes(id) ? addons.filter((item) => item !== id) : [...addons, id] });
  }
  return (
    <>
      <div class="sub-row">
        <button type="button" class="btn" onClick={back} disabled={busy}>
          {t('กลับไปดูแพ็กเกจ', 'Back to plan')}
        </button>
        <div class="sub-cycle">
          {(['month', 'year'] as const).map((id) => (
            <button
              type="button"
              key={id}
              disabled={busy}
              aria-pressed={cycle === id}
              onClick={() => setOffer({ ...offer, cycle: id })}
            >
              {id === 'month' ? t('รายเดือน', 'Monthly') : t('รายปี', 'Yearly')}
            </button>
          ))}
        </div>
      </div>
      <div class="sub-plans">
        {PLAN_IDS.filter((id) => id !== 'free').map((id) => {
          const p = PLANS[id];
          return (
            <button
              type="button"
              key={id}
              class="sub-card"
              disabled={busy}
              aria-pressed={id === plan}
              onClick={() =>
                setOffer({ ...offer, plan: id, addons: addons.filter((item) => addonsFor(id).includes(item)) })
              }
            >
              <b>{p.name}</b>
              <span>{price(quote({ plan: id, cycle, addons: [] }, !!view.introLeft)!)}</span>
              <small>
                {t(
                  `${p.members} คน · ${p.rooms} ห้อง`,
                  `${p.members} members · ${p.rooms} room${p.rooms > 1 ? 's' : ''}`,
                )}
              </small>
            </button>
          );
        })}
      </div>
      <section class="sub-card">
        <h3>{t('ส่วนเสริมของบ้าน', 'House add-ons')}</h3>
        {plan === 'team' && (
          <p>{t('รวม People, Work, Connect และ Voice แล้ว', 'Includes People, Work, Connect and Voice.')}</p>
        )}
        {plan === 'business' && <p>{t('รวมส่วนเสริมทั้งหมดแล้ว', 'All add-ons are included.')}</p>}
        {annual && options.length > 0 && <p>{t('ราคาส่วนเสริมรวม 12 เดือน', 'Add-on prices cover 12 months.')}</p>}
        {options.map((id) => (
          <label class="sub-addon" key={id}>
            <input type="checkbox" checked={addons.includes(id)} disabled={busy} onChange={() => toggle(id)} />
            <span>
              <span class="sub-row">
                <b>{addonName(id)}</b>
                <b>+ {baht(ADDONS[id].price * (annual ? 12 : 1))}</b>
              </span>
              <small>{addonDescription(id)}</small>
            </span>
          </label>
        ))}
      </section>
      <section class="sub-card sub-banner">
        <div aria-live="polite">
          <div class="sub-row">
            <b>{offerName(chosen)}</b>
            <strong>{price(chosen)}</strong>
          </div>
          {!!view.introLeft && chosen.total < chosen.regular && (
            <p>
              {t(
                `โปร Lite อีก ${view.introLeft} รอบ รวมรอบนี้ จากนั้น ${baht(chosen.regular)}/เดือน`,
                `Lite offer · ${view.introLeft} payments left, then ${baht(chosen.regular)}/month.`,
              )}
            </p>
          )}
          {!!view.introLeft && chosen.total === chosen.regular && (
            <p class="sub-alert">{t('โปร Lite ที่เหลือจะสิ้นสุดเมื่ออนุมัติ', 'Approval ends the Lite offer.')}</p>
          )}
          <p>
            {t(
              `${chosen.members} คน · ${chosen.rooms} ห้องโครงการ · ${chosen.storageMB} MB · ถอดเสียง ${chosen.minutes} นาที/เดือน`,
              `${chosen.members} members · ${chosen.rooms} project room${chosen.rooms > 1 ? 's' : ''} · ${chosen.storageMB} MB · ${chosen.minutes} min/month transcription`,
            )}
          </p>
          {blocked && <p class="sub-alert">{t(`สิทธิ์ไม่พอสำหรับ${blocked}`, `Insufficient capacity for ${blocked}.`)}</p>}
        </div>
        <p>
          {t(
            'ราคาต่อบ้านก่อนภาษี รอผู้ดูแลระบบอนุมัติ ไม่มีการตัดเงินอัตโนมัติ',
            'Pre-tax per house. Approval required. No automatic charges.',
          )}
        </p>
        <p>
          {trial || current.plan === 'free'
            ? t('เริ่มใช้เมื่ออนุมัติ', 'Starts on approval.')
            : t('เริ่มเมื่อสิ้นรอบปัจจุบัน', 'Starts next term.')}
        </p>
        <ConfirmButton
          key={JSON.stringify(offer)}
          class="btn primary"
          disabled={busy || !!blocked}
          label={t('ส่งคำขอ', 'Send request')}
          confirm={t('ยืนยันส่งคำขอ', 'Confirm request')}
          onConfirm={() => send({ action: 'request', revision, offer })}
        />
      </section>
    </>
  );
}
