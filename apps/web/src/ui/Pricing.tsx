import {
  ADDON_IDS,
  ADDONS,
  type Cycle,
  INTRO_HOUSES,
  INTRO_MONTHS,
  INTRO_PRICE,
  type Needs,
  PLAN_IDS,
  PLANS,
  type Quote,
  quoteOffers,
  TRIAL_DAYS,
} from '@tangwong/protocol/plans';
import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../lib/i18n';
import { mode } from '../lib/store';
import { LanguagePicker, ThemeSelect } from './DisplayOptions';
import { addonDescription, addonName, baht, offerName, period } from './plan-copy';
import '../styles/pricing.css';

const roomCount = (rooms: number) => t(`${rooms} ห้องโครงการ`, `${rooms} project room${rooms === 1 ? '' : 's'}`);
const capacity = (members: number) => t(`สมาชิกสูงสุด ${members} คน`, `Up to ${members} members`);
const transcript = (minutes: number) => t(`ถอดเสียง ${minutes} นาที/เดือน`, `${minutes} transcription minutes/month`);
const customMinimum = PLANS.business.members + 1;

function CycleSwitch({ cycle, change }: { cycle: Cycle; change: (value: Cycle) => void }) {
  return (
    <fieldset class="price-cycle chipset" aria-label={t('รอบชำระเงิน', 'Billing period')}>
      <button type="button" aria-pressed={cycle === 'month'} onClick={() => change('month')}>
        {t('รายเดือน', 'Monthly')}
      </button>
      <button type="button" aria-pressed={cycle === 'year'} onClick={() => change('year')}>
        {t('รายปี', 'Yearly')}
      </button>
    </fieldset>
  );
}

function Plans({ cycle }: { cycle: Cycle }) {
  const features = {
    free: [
      t('คุยเสียง แชท และบอร์ดงาน', 'Voice, chat and task board'),
      t('รับงานจากประชุม เก็บลิงก์', 'Meeting tasks and saved links'),
    ],
    lite: [
      t('ทุกอย่างใน Free', 'Everything in Free'),
      t('แผนเช้า สรุปเย็น ภาพรวมทีม ขอคนช่วย', 'Daily plans, wrap-ups, team progress and help requests'),
    ],
    team: ['Lite + People + Work + Connect'],
    business: ['Team + Insights', t('นัดช่วยตั้งค่า', 'Setup by appointment')],
  };
  return (
    <div class="price-plans">
      {PLAN_IDS.map((id) => {
        const plan = PLANS[id];
        const fee = cycle === 'month' ? plan.price : plan.annual;
        const storage = plan.storageMB >= 1000 ? `${plan.storageMB / 1000} GB` : `${plan.storageMB} MB`;
        return (
          <article key={id} class={`price-card price-${id}`}>
            <h3>
              {plan.name}
              {id === 'lite' && <span>{t('แนะนำ', 'Our pick')}</span>}
            </h3>
            <p class="price-number">
              <strong>{baht(fee)}</strong> / {period(cycle)}
            </p>
            {cycle === 'year' && fee > 0 && (
              <p class="price-saving">
                {t('ประหยัด', 'Save')} {baht(plan.price * 12 - fee)}
              </p>
            )}
            <p class="price-members">{capacity(plan.members)}</p>
            <ul>
              <li>
                {roomCount(plan.rooms)} · {t('ไฟล์', 'Storage')} {storage}
              </li>
              {features[id].map((text) => (
                <li key={text}>{text}</li>
              ))}
              {plan.minutes > 0 && <li>{transcript(plan.minutes)}</li>}
            </ul>
          </article>
        );
      })}
    </div>
  );
}

function Addons({ cycle }: { cycle: Cycle }) {
  return (
    <section>
      <h2>{t('เพิ่มเฉพาะสิ่งที่ทีมใช้', 'Choose your add-ons')}</h2>
      <p>
        {t(
          'Lite เพิ่มส่วนเสริมได้ทุกแบบ Team เพิ่มได้เฉพาะ Insights บ้านละ 1 ชุดต่อแบบ',
          'Lite supports all add-ons. Team can add Insights. One of each per house.',
        )}
      </p>
      <div class="price-extras">
        {ADDON_IDS.map((id) => (
          <article key={id}>
            <h3>{addonName(id)}</h3>
            <strong>
              + {baht(ADDONS[id].price * (cycle === 'year' ? 12 : 1))} / {period(cycle)}
            </strong>
            <p>{addonDescription(id)}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

function RequestText({ text }: { text: string }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState<boolean>();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      field.current?.focus();
      field.current?.select();
      setCopied(false);
    }
  };
  return (
    <>
      <p>{t('คัดลอกเพื่อส่งให้ทีมตั้งวงด้วยตัวเอง', 'Copy and send this request to TangWong yourself.')}</p>
      <textarea aria-label={t('ข้อความขอใบเสนอราคา', 'Quote request')} readOnly rows={5} value={text} ref={field} />
      <button class="btn" type="button" onClick={copy}>
        {t('คัดลอกข้อความ', 'Copy request')}
      </button>
      <span role="status">
        {copied === true
          ? t('คัดลอกแล้ว', 'Copied')
          : copied === false
            ? t('เลือกข้อความไว้แล้ว กดคัดลอกได้เลย', 'Text selected. Copy manually.')
            : ''}
      </span>
    </>
  );
}

function Estimate({ needs, offers, tools }: { needs: Needs; offers: Quote[]; tools: string[] }) {
  const { members, rooms, minutes, cycle } = needs;
  const [best, other] = offers;
  if (!best) {
    const request = [
      t(`ขอใบเสนอราคาตั้งวงสำหรับสมาชิก ${members} คน`, `Please quote TangWong for ${members} members`),
      roomCount(rooms),
      transcript(minutes),
      ...tools,
    ].join('\n');
    return (
      <>
        <h3>
          {members >= customMinimum
            ? t('ติดต่อเพื่อขอราคาเฉพาะองค์กร', 'Enterprise quote')
            : t('ขอประเมินการใช้งานเพิ่มเติม', 'Request a capacity review')}
        </h3>
        <RequestText key={request} text={request} />
      </>
    );
  }
  const discounted = best.total < best.regular;
  const renewal = offers.find((offer) => offer.regular < best.regular);
  const average = baht(Math.round((best.total * 100) / 12) / 100);
  return (
    <>
      <p>{t('ราคาต่ำสุดสำหรับสิ่งที่เลือก', 'Lowest price for your selection')}</p>
      <h3>{offerName(best)}</h3>
      <p class="price-number">
        <strong>{baht(best.total)}</strong> / {period(cycle)}
      </p>
      {discounted && (
        <p>
          {t(
            `ตั้งแต่เดือนที่ ${INTRO_MONTHS + 1} จ่าย ${baht(best.regular)} ต่อเดือน`,
            `From month ${INTRO_MONTHS + 1}, pay ${baht(best.regular)} per month`,
          )}
        </p>
      )}
      <p>
        {cycle === 'year'
          ? t(`เฉลี่ย ${average} ต่อเดือน`, `${average} per month on average`)
          : t(`รวมปีแรก ${baht(best.firstYear)}`, `First year total ${baht(best.firstYear)}`)}
      </p>
      <p>
        {capacity(best.members)} · {roomCount(best.rooms)}
        {best.minutes > 0 && ` · ${transcript(best.minutes)}`}
      </p>
      {renewal ? (
        <p class="price-alt">
          {t(
            `หลังหมดโปร ${offerName(renewal)} ถูกกว่าที่ ${baht(renewal.regular)}/เดือน`,
            `After the offer, ${offerName(renewal)} costs less at ${baht(renewal.regular)}/month.`,
          )}
        </p>
      ) : (
        other && (
          <p class="price-alt">
            {t('อีกทางเลือก', 'Alternative')} · {offerName(other)} · {baht(other.total)} / {period(cycle)}
          </p>
        )
      )}
    </>
  );
}

const baseNeeds = {
  members: String(PLANS.lite.members),
  rooms: '1',
  minutes: '0',
  daily: false,
  work: false,
  connect: false,
  insights: false,
  automation: false,
  promo: false,
};
const toolIds = ['daily', 'work', 'connect', 'insights', 'automation'] as const;

export function Pricing() {
  const title = t('แพ็กเกจและราคา', 'Plans and pricing');
  const [cycle, setCycle] = useState<Cycle>('month');
  const [form, setForm] = useState(baseNeeds);
  const calculator = useRef<HTMLElement>(null);
  const seats = useRef<HTMLInputElement>(null);
  const edit = (changes: Partial<typeof baseNeeds>) => setForm((prev) => ({ ...prev, ...changes }));
  function showCalculator(enterprise = false) {
    if (enterprise)
      edit({
        members: valid('members') && members >= customMinimum ? form.members : String(customMinimum),
        promo: false,
      });
    calculator.current?.scrollIntoView({ block: 'start' });
    seats.current?.focus({ preventScroll: true });
    seats.current?.select();
  }
  useEffect(() => {
    if (location.hash === '#enterprise') showCalculator(true);
  }, []);
  useEffect(() => {
    const before = document.title;
    document.title = `${title} · ${t('ตั้งวง', 'TangWong')}`;
    return () => {
      document.title = before;
    };
  }, [title]);

  const dimensions = {
    members: t('สมาชิกทั้งหมด', 'Total members'),
    rooms: t('ห้องโครงการ', 'Project rooms'),
    minutes: t('ถอดเสียงบนคลาวด์ (นาที/เดือน)', 'Cloud transcription (minutes/month)'),
  };
  const tools = {
    daily: t('แผนเช้าและสรุปเย็น', 'Daily plans and wrap-ups'),
    work: t('คลังความรู้และปฏิทิน', 'Knowledge base and calendar'),
    connect: t('เชื่อมเครื่องมือ', 'Integrations'),
    insights: t('วิเคราะห์ภาพรวม', 'Insights and reporting'),
    automation: t('กฎแจ้งเตือนอัตโนมัติ', 'Notification rules'),
  };
  const countIds = ['members', 'rooms', 'minutes'] as const;
  const valid = (key: (typeof countIds)[number]) =>
    /^\d+$/.test(form[key]) &&
    Number.isSafeInteger(Number(form[key])) &&
    Number(form[key]) >= (key === 'minutes' ? 0 : 1);
  const members = Number(form.members),
    rooms = Number(form.rooms),
    minutes = Number(form.minutes);
  const needs = { ...form, members, rooms, minutes, cycle };
  const complete = countIds.every(valid);
  const offers = complete ? quoteOffers(needs) : [];
  const allowIntro = cycle === 'month' && offers.some((offer) => offer.plan === 'lite');
  const requiredByRules = (id: (typeof toolIds)[number]) => form.automation && (id === 'connect' || id === 'insights');
  const included = toolIds.filter((id) => form[id] || requiredByRules(id));
  return (
    <main class="pricing lobby">
      <header>
        <div class="price-wrap price-row">
          <a class="welcome-brand" href="/" aria-label={t('กลับหน้าแรก', 'Back to home')}>
            <img width={40} height={40} src="/icons/welcome-house.png" alt="" />
            {t('ตั้งวง', 'TangWong')}
          </a>
          <div class="display-options">
            <LanguagePicker />
            <ThemeSelect />
          </div>
        </div>
      </header>
      <div class="price-wrap">
        <div class="price-hero">
          <img
            src={mode.value === 'night' ? '/icons/welcome-night.png' : '/icons/welcome-garden.png'}
            width={800}
            height={220}
            alt=""
          />
          <div>
            <h1>{title}</h1>
            <p>{t('จ่ายรายบ้าน ใช้ร่วมกันทุกห้อง', 'One price per house, shared across rooms.')}</p>
            <button type="button" class="welcome-button" onClick={() => showCalculator()}>
              {t('ลองคำนวณราคา', 'Estimate your price')} ↓
            </button>
          </div>
        </div>
        <section>
          <div class="price-row">
            <h2>{t('เลือกบ้านให้พอดีกับทีม', 'Find your team’s plan')}</h2>
            <CycleSwitch cycle={cycle} change={setCycle} />
          </div>
          {cycle === 'year' && (
            <p>{t('จ่ายล่วงหน้า 12 เดือน ส่วนเสริมคิดราคาเต็ม', 'Pay 12 months up front, including full-price add-ons.')}</p>
          )}
          <Plans cycle={cycle} />
          <p class="price-trial">
            {t(
              `เจ้าของบ้านที่ร่วมโครงการลองใช้ Lite ฟรี ${TRIAL_DAYS} วัน ผ่านเมนู “แพ็กเกจและการใช้งาน”`,
              `Eligible owners can try Lite for ${TRIAL_DAYS} days under Plan and usage.`,
            )}
          </p>
          <div class="price-row price-custom">
            <div>
              <h3>{t(`ทีมตั้งแต่ ${customMinimum} คนขึ้นไป`, `Teams of ${customMinimum} or more`)}</h3>
              <p>{t('ติดต่อทีมตั้งวงเพื่อขอราคาเฉพาะองค์กร', 'Contact TangWong for an enterprise quote.')}</p>
            </div>
            <button class="btn" type="button" onClick={() => showCalculator(true)}>
              {t('เตรียมคำขอใบเสนอราคา', 'Prepare a quote request')}
            </button>
          </div>
          <p class="price-promo">
            <strong>{t('ข้อเสนอเปิดตัว', 'Launch offer')} · </strong>
            {t(
              `บ้านใหม่ ${INTRO_HOUSES} บ้านแรกใช้ Lite ${baht(INTRO_PRICE)}/เดือน นาน ${INTRO_MONTHS} เดือน จากนั้น ${baht(PLANS.lite.price)}/เดือน ส่วนเสริมราคาเต็ม เฉพาะรายเดือน`,
              `First ${INTRO_HOUSES} new houses get Lite at ${baht(INTRO_PRICE)}/month for ${INTRO_MONTHS} months, then ${baht(PLANS.lite.price)}/month. Full-price add-ons. Monthly only.`,
            )}
          </p>
        </section>
        <Addons cycle={cycle} />
        <section class="price-calculator" ref={calculator}>
          <div class="price-row">
            <h2>{t('ทีมคุณเหมาะกับแพ็กเกจไหน', 'What fits your team?')}</h2>
            <CycleSwitch cycle={cycle} change={setCycle} />
          </div>
          <div class="price-split">
            <div>
              <div class="chipset">
                {PLAN_IDS.map((id) => (
                  <button
                    type="button"
                    key={id}
                    onClick={() => setForm({ ...baseNeeds, members: String(PLANS[id].members) })}
                  >
                    {t(`${PLANS[id].members} คน`, `${PLANS[id].members} people`)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setForm({ ...baseNeeds, members: '50', rooms: '3', minutes: '300', connect: true })}
                >
                  {t('หลายเครื่องมือ', 'Multiple tools')}
                </button>
              </div>
              <div class="price-fields">
                {countIds.map((id) => (
                  <label class="field" key={id}>
                    {dimensions[id]}
                    <input
                      ref={id === 'members' ? seats : undefined}
                      type="number"
                      inputMode="numeric"
                      name={id}
                      min={id === 'minutes' ? 0 : 1}
                      value={form[id]}
                      aria-invalid={!valid(id)}
                      onInput={(e) => edit({ [id]: e.currentTarget.value })}
                    />
                  </label>
                ))}
              </div>
              <div class="price-tools">
                {toolIds.map((id) => (
                  <label key={id}>
                    <input
                      name={id}
                      type="checkbox"
                      disabled={requiredByRules(id)}
                      checked={included.includes(id)}
                      onChange={(e) => edit({ [id]: e.currentTarget.checked })}
                    />
                    {tools[id]}
                  </label>
                ))}
                <label>
                  <input
                    name="promo"
                    type="checkbox"
                    disabled={!allowIntro}
                    checked={allowIntro && form.promo}
                    onChange={(e) => edit({ promo: e.currentTarget.checked })}
                  />
                  {t('จำลองโปรเปิดตัว Lite', 'Preview Lite offer')}
                </label>
              </div>
              <p>{t('กฎแจ้งเตือนใช้ทั้ง Connect และ Insights', 'Notification rules require Connect and Insights.')}</p>
            </div>
            <div class="price-result" aria-live="polite">
              {complete ? (
                <Estimate needs={needs} offers={offers} tools={included.map((id) => tools[id])} />
              ) : (
                <p>
                  {t(
                    'กรอกจำนวนเต็มทุกช่อง สมาชิกและห้องอย่างน้อย 1 เวลาถอดเสียงเริ่มที่ 0 นาที',
                    'Whole numbers only. Minimum 1 member, 1 room and 0 minutes.',
                  )}
                </p>
              )}
            </div>
          </div>
        </section>
        <details>
          <summary>{t('วิธีนับโควตา', 'How quotas work')}</summary>
          <ul>
            <li>
              {t(
                'นับสมาชิกที่ตอบรับ รวมเจ้าของและผู้ดูแล คนละหนึ่งครั้งต่อบ้าน',
                'Accepted members, owners and admins count once per house.',
              )}
            </li>
            <li>
              {t(
                'นับเวลาที่ถอดเสียงสำเร็จแยกตามไมค์ เช่น 2 ไมค์ ไมค์ละ 5 นาที รวม 10 นาที',
                'Only successful transcripts count. Two mics at 5 minutes each use 10 minutes.',
              )}
            </li>
            <li>
              {t(
                'ผู้ดูแลเลือกเปิดเครื่องมือได้ สิทธิ์เข้าห้องคงเดิม ค่าบริการภายนอกจ่ายแยก',
                'Admins enable tools. Room access stays unchanged. External fees are separate.',
              )}
            </li>
          </ul>
        </details>
        <footer>
          {t('ราคาช่วงทดลองยังไม่รวมภาษี หน้านี้ไม่สมัครหรือเรียกเก็บเงิน', 'Pilot prices before tax. No sign-up or charge here.')}
        </footer>
      </div>
    </main>
  );
}
