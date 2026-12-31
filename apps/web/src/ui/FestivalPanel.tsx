import { useSignal } from '@preact/signals';
import { houseDayStart } from '@tangwong/protocol';
import {
  activeFestival,
  FESTIVAL_IDS,
  type FestivalId,
  type FestivalMode,
  festivalWindow,
} from '@tangwong/protocol/festival';
import { useMemo, useRef, useState } from 'preact/hooks';
import { ApiError, api } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { newYearNow, newYearView, setNewYearView } from '../lib/new-year';
import { Modal } from './common';
import { FestivalIcon, FestivalScene, festivals } from './festival-art';
import { festivalDisplay } from './festival-state';
import { useHouseDay } from './Journal';
import '../styles/festival-panel.css';

const pages = ['ห้องวันนี้', 'ปฏิทิน', 'สมุดบ้าน'] as const;
const phases = { before: 'ก่อนงาน', during: 'วันงาน', after: 'หลังงาน' };
const display = { full: 'ภาพเคลื่อนไหว', still: 'ภาพนิ่ง', off: 'ซ่อน' };
type Phase = keyof typeof phases;
type Page = (typeof pages)[number];
type Item = 0 | 1 | 2;

const date = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' });

function calendar(day: number, created: number) {
  const today = new Date(day * 86_400_000);
  return FESTIVAL_IDS.map((id) => {
    const year = today.getUTCFullYear() + Number(id === 'newyear' && today.getUTCMonth() === 11);
    const dates = festivalWindow(id, year, created);
    let when = id === 'birthday' ? 'ครบรอบปีหน้า' : 'เลือกเปิดเอง';
    if (dates) {
      const start = date.format(dates.start);
      const end = date.format(dates.end - 1);
      when = start === end ? start : `${start} – ${end}`;
    }
    return { id, when, start: dates?.start ?? Infinity };
  }).sort((a, b) => a.start - b.start);
}

function Choices<K extends string>({
  label,
  options,
  value,
  select,
}: {
  label: string;
  options: Record<K, string>;
  value: K;
  select: (key: K) => void;
}) {
  return (
    <fieldset class="fp-switch" aria-label={label}>
      {(Object.keys(options) as K[]).map((key) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => select(key)}>
          {options[key]}
        </button>
      ))}
    </fieldset>
  );
}

function Album({ progress, show }: { progress: Record<string, number>; show: boolean }) {
  const memories = Object.keys(progress)
    .sort()
    .reverse()
    .flatMap((key) => {
      const id = FESTIVAL_IDS.find((id) => key.slice(5) === id);
      if (!id || progress[key] !== 7) return [];
      const item = festivals[id];
      return (
        <li key={key}>
          {show && <FestivalIcon id={id} size={52} />}
          <div>
            <small>
              {item.name} · {Number(key.slice(0, 4)) + 543}
            </small>
            <h4>{item.memory}</h4>
            <p>{item.surprise}</p>
          </div>
        </li>
      );
    });
  return (
    <section class="fp-album">
      <h3>ของที่ระลึกของบ้าน</h3>
      <p>{memories.length ? `เก็บไว้ด้วยกัน ${memories.length} ชิ้น` : 'ช่วยกันเติมห้องวันนี้ครบ 3 อย่างเพื่อรับของที่ระลึกชิ้นแรก'}</p>
      {memories.length > 0 && <ul>{memories}</ul>}
    </section>
  );
}

export function FestivalPanel({ house, close, quiet }: { house: HouseSession; close: () => void; quiet: boolean }) {
  const today = useHouseDay(house, true);
  const now = houseDayStart(today);
  const info = house.house.value;
  const created = info?.created ?? now;
  const days = useMemo(() => calendar(today, created), [today, created]);
  const canManage = house.role.value === 'owner' || house.isCoOwner();
  const online = !!info && house.status.value === 'open';
  const mode = info?.festival?.mode ?? 'off';
  // A house that never chose shows no scene but still counts down to New Year, so it can be switched off as well.
  const ended = info?.festival?.mode === 'off';
  const progress = info?.festival?.progress ?? {};
  const active = info && activeFestival(mode, now, info.created);
  const scheduled = info && activeFestival('auto', now, info.created);
  const [page, setPage] = useState<Page>(active ? 'ห้องวันนี้' : 'ปฏิทิน');
  const [sample, setSample] = useState<FestivalId>(active?.id ?? scheduled?.id ?? FESTIVAL_IDS[0]);
  const [stage, setStage] = useState<Phase>('during');
  const [trial, setTrial] = useState(0);
  const [error, setError] = useState('');
  const busy = useSignal(false);
  const top = useRef<HTMLDivElement>(null);
  const preview = page === 'ปฏิทิน';
  const id = preview ? sample : active?.id;
  const event = id && festivals[id];
  const phase = preview ? stage : (active?.phase ?? 'during');
  const mask = preview ? trial : active ? (progress[active.key] ?? 0) : 0;
  const count = [1, 2, 4].filter((bit) => mask & bit).length;
  const pref = festivalDisplay.value;
  const show = pref !== 'off';
  const still = quiet || pref === 'still';
  const modeName = mode === 'off' ? 'ปิดอยู่' : mode === 'auto' ? 'ตามปฏิทิน' : festivals[mode]?.name;

  function visit(next: Page) {
    setPage(next);
    setError('');
    top.current?.focus({ preventScroll: true });
    top.current?.closest('.modal')?.scrollTo(0, 0);
  }
  function inspect(next: FestivalId) {
    setSample(next);
    setTrial(0);
    setStage('during');
    visit('ปฏิทิน');
  }

  // Only house broadcasts feed the shared scene and album. Trials never use a house key.
  async function save(change: FestivalMode | Item) {
    if (!online || busy.value) return;
    busy.value = true;
    setError('');
    try {
      if (typeof change === 'string' && canManage) {
        await api.setFestival(house.id, change);
        visit('ห้องวันนี้');
      } else if (typeof change === 'number' && active?.phase === 'during') {
        await api.addFestivalItem(house.id, active.key, change);
      }
    } catch (e) {
      setError(e instanceof ApiError && e.status === 409 ? 'เทศกาลเปลี่ยนแล้ว ลองดูห้องวันนี้อีกครั้ง' : 'บันทึกไม่สำเร็จ ลองอีกครั้งนะ');
    } finally {
      busy.value = false;
    }
  }

  return (
    <Modal open icon="calendar" title="เทศกาลของบ้าน" sub={`ทั้งบ้าน · ${modeName}`} sheet onClose={close}>
      <div class="festival-panel" lang="th">
        <div class="fp-row">
          <nav aria-label="มุมเทศกาล" class="fp-switch">
            {pages.map((p) => (
              <button
                type="button"
                key={p}
                aria-pressed={p === page}
                onClick={() => {
                  setError('');
                  setPage(p);
                }}
              >
                {p}
              </button>
            ))}
          </nav>
          <div class="fp-row">
            <small>เฉพาะเครื่องนี้</small>
            <Choices
              label="แสดงผลเฉพาะเครื่องนี้"
              options={display}
              value={pref}
              select={(v) => {
                festivalDisplay.value = v;
              }}
            />
          </div>
        </div>
        {newYearNow(house.serverNow()) && (
          <div class="fp-row">
            <small>นับถอยหลังปีใหม่บนแผนที่</small>
            {ended ? (
              <small>ปิดไว้ทั้งบ้าน</small>
            ) : (
              <Choices
                label="นับถอยหลังปีใหม่บนแผนที่"
                options={{ open: 'กระดานใหญ่', small: 'ปุ่มเล็ก', off: 'ไม่แสดง' }}
                value={newYearView.value}
                select={setNewYearView}
              />
            )}
          </div>
        )}
        <div ref={top} tabIndex={-1} class="fp-content">
          {quiet && <p class="fp-notice">พักกิจกรรมและภาพเคลื่อนไหวบนเครื่องนี้ระหว่างประชุม โฟกัส หรือคอลทั้งบ้าน</p>}
          {!online && <p role="status">รอเชื่อมต่อกับบ้านอีกครั้ง</p>}
          {error && (
            <p role="alert" class="fp-notice">
              {error}
            </p>
          )}
          {page === 'สมุดบ้าน' ? (
            <Album progress={progress} show={show} />
          ) : id && event ? (
            <section
              class={`fp-hero${show ? '' : ' fp-text'}`}
              aria-label={preview ? 'ตัวอย่างเฉพาะเครื่องนี้' : 'กิจกรรมของบ้าน'}
            >
              {show && (
                <div class="fp-art">
                  <FestivalScene id={id} phase={phase} mask={mask} still={still} />
                </div>
              )}
              <div class="fp-story">
                <div class="fp-row">
                  <strong>
                    {preview ? 'ตัวอย่าง' : phases[phase]} · {event.name}
                  </strong>
                  {preview ? (
                    <Choices label="ช่วงเวลาตัวอย่าง" options={phases} value={stage} select={setStage} />
                  ) : (
                    <small>{mode === 'auto' ? days.find((d) => d.id === id)?.when : 'เปิดจนกว่าจะเปลี่ยน'}</small>
                  )}
                </div>
                <h3>{phase === 'before' ? 'มีของมาส่งที่บ้าน' : phase === 'after' ? 'เก็บเรื่องดี ๆ ไว้ด้วยกัน' : event.title}</h3>
                {phase === 'during' ? (
                  <>
                    <p>{event.story}</p>
                    <div class="fp-row">
                      <b>{event.action}</b>
                      <small>{count} / 3</small>
                    </div>
                    <div class="fp-items">
                      {([0, 1, 2] as const).map((item) => {
                        const used = !!(mask & (1 << item));
                        return (
                          <button
                            key={item}
                            type="button"
                            aria-pressed={used}
                            aria-disabled={(used && !preview) || undefined}
                            disabled={quiet || (!preview && (busy.value || !online))}
                            onClick={() => {
                              if (preview) setTrial((value) => value ^ (1 << item));
                              else if (!used) void save(item);
                            }}
                          >
                            {used && <span aria-hidden="true">✓ </span>}
                            {event.options[item]}
                          </button>
                        );
                      })}
                    </div>
                    <p class={mask === 7 ? 'fp-notice' : 'fp-hint'} aria-live="polite">
                      {mask === 7
                        ? event.surprise
                        : preview
                          ? 'ลองเลือกได้เลย ตัวอย่างนี้เห็นเฉพาะคุณ'
                          : 'ทุกคนในบ้านช่วยกันเติมได้ ครบ 3 อย่างแล้วมีเซอร์ไพรส์'}
                    </p>
                  </>
                ) : (
                  <p>
                    {phase === 'before'
                      ? 'แวะดูของใบ้ริมหน้าต่าง แล้วกลับมาเล่นด้วยกันในวันงาน'
                      : mask === 7
                        ? event.surprise
                        : 'ห้องกลับมาเงียบอีกครั้ง แล้วเจอกันงานหน้า'}
                  </p>
                )}
                {mask === 7 && phase !== 'before' && (
                  <strong>
                    {preview ? 'ตัวอย่างของที่ระลึก' : 'เก็บในสมุดบ้านแล้ว'} · {event.memory}
                  </strong>
                )}
              </div>
            </section>
          ) : (
            <div class="fp-empty">
              <h3>{mode === 'off' ? 'บ้านนี้ยังไม่ได้เปิดเทศกาล' : 'วันนี้พักผ่อนที่บ้าน'}</h3>
              <button type="button" class="btn" onClick={() => visit('ปฏิทิน')}>
                ดูปฏิทินเทศกาล
              </button>
            </div>
          )}
          {preview && (
            <>
              {canManage && (
                <section class="fp-owner" aria-label="ตั้งค่าสำหรับทั้งบ้าน">
                  <small>
                    เลือกธีมเองเพื่อใช้ทันทีจนกว่าจะเปลี่ยน หรือให้เปลี่ยนตามปฏิทินเวลาไทย
                    {newYearNow(house.serverNow()) && ' ถ้าปิดเทศกาล นับถอยหลังปีใหม่จะหายไปทั้งบ้านด้วย'}
                  </small>
                  <button
                    type="button"
                    class="btn primary"
                    disabled={!online || busy.value || mode === sample}
                    onClick={() => save(sample)}
                  >
                    ใช้ธีมนี้ทั้งบ้าน
                  </button>
                  <button
                    type="button"
                    class="btn"
                    disabled={!online || busy.value || mode === 'auto'}
                    onClick={() => save('auto')}
                  >
                    เปิดตามปฏิทิน
                  </button>
                  <button
                    type="button"
                    class="btn"
                    disabled={!online || busy.value || ended}
                    onClick={() => save('off')}
                  >
                    ปิดเทศกาลทั้งบ้าน
                  </button>
                </section>
              )}
              <div class="fp-row">
                <h3>ปฏิทินของบ้าน</h3>
                <small>
                  เวลาไทย ·{' '}
                  {scheduled ? `วันนี้ ${festivals[scheduled.id].name} (${phases[scheduled.phase]})` : 'วันนี้ไม่มีงานตามปฏิทิน'}
                </small>
              </div>
              <small>แตะดูตัวอย่าง · ตั้งวงกำหนดวันงาน ส่วนวันเกิดบ้านนับจากวันที่สร้าง</small>
              <div class="fp-grid">
                {days.map(({ id: key, when }) => {
                  const item = festivals[key];
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-label={`ดูตัวอย่าง${item.name}`}
                      aria-pressed={sample === key}
                      onClick={() => inspect(key)}
                    >
                      {show && <FestivalIcon id={key} size={42} />}
                      <span>
                        {item.name}
                        <small>{when}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
