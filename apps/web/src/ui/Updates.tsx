import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { language, t } from '../lib/i18n';
import { lazyOf } from '../lib/lazy';
import { manualAt, openManual } from '../lib/manual';
import { mode } from '../lib/store';
import {
  type Chosen,
  choose,
  type Day,
  headlines,
  KINDS,
  type Kind,
  type Note,
  newsFile,
  openNews,
  period,
  sum,
  wholeNews,
} from '../lib/updates';
import { Icon } from './common';
import { OutsideHead } from './OutsideHead';
import '../styles/updates.css';

const Manual = lazyOf(() => import('./Manual').then((m) => m.Manual), null);

/** To the card of the manual that explains an entry. */
const GuideLink = ({ at }: { at?: string }) =>
  at ? (
    <button class="btn sm" type="button" onClick={() => openManual(at)}>
      <Icon name="help" />
      {t('อ่านในคู่มือ', 'Read in the manual')}
    </button>
  ) : null;

type View = 'days' | 'all';
/** What one more step brings: days of the summary, or entries of the full list. */
const STEP = { days: 4, all: 20 };
/** How many headlines of a kind a day's summary has. */
const HEADLINES = { new: 4, improved: 3, fixed: 3 };
const ICONS = { new: 'star', improved: 'bulb', fixed: 'check' };
/** The whole list, which a search needs, beside the files that are numbered from 1. */
const WHOLE = 0;

/** The days, and their entries as the page comes to need them. */
function useNews() {
  const [days, set] = useState<Day[]>();
  const [failed, fail] = useState(false);
  const [attempt, tryAgain] = useState(0);
  const [files, mark] = useState<Record<number, 'asked' | 'failed' | undefined>>({});
  const page = useRef<AbortController | null>(null);
  useEffect(() => {
    const stop = new AbortController();
    page.current = stop;
    openNews(stop.signal).then(
      (found) => {
        if (!stop.signal.aborted) set(found);
      },
      () => {
        if (!stop.signal.aborted) fail(true);
      },
    );
    return () => stop.abort();
  }, [attempt]);
  async function load(file: number) {
    const signal = page.current?.signal;
    if (!signal || !days || files[file] === 'asked') return;
    const note = (state?: 'asked' | 'failed') => {
      if (!signal.aborted) mark((now) => ({ ...now, [file]: state }));
    };
    note('asked');
    try {
      if (file === WHOLE) set(await wholeNews(signal));
      else {
        const found = await newsFile(days, file, signal);
        set((now) => now?.map((d) => (d.file === file && !d.notes ? { ...d, notes: found.get(d.day) } : d)));
      }
      note();
    } catch {
      note('failed');
    }
  }
  const retry = () => {
    fail(false);
    tryAgain((n) => n + 1);
  };
  return { days, failed, files, load, retry };
}

type Names = Record<Kind, string>;

/** One square for each entry: how much a day brought, and of what. */
function Blocks({ counts, names }: { counts: Chosen['counts']; names: Names }) {
  const kinds = KINDS.filter((kind) => counts[kind]);
  const label = (kind: Kind) => `${names[kind]} ${counts[kind]}`;
  return (
    <div class="news-blocks" role="img" aria-label={kinds.map(label).join(' · ')}>
      {kinds.map((kind) => (
        <span key={kind} data-kind={kind} title={label(kind)}>
          {Array.from({ length: counts[kind] }, (_, i) => (
            <i key={i} />
          ))}
        </span>
      ))}
    </div>
  );
}

const Tag = ({ kind, children }: { kind: Kind; children: ComponentChildren }) => (
  <span class="news-tag">
    <Icon name={ICONS[kind]} />
    {children}
  </span>
);

/** Every entry in full. */
const Entries = ({ notes, names }: { notes: Note[]; names: Names }) => (
  <>
    {notes.map((note) => (
      <article key={note.id} data-kind={note.kind}>
        <Tag kind={note.kind}>{names[note.kind]}</Tag>
        <div>
          <h3>{note[language.value][0]}</h3>
          <p>{note[language.value][1]}</p>
          <GuideLink at={note.guide} />
        </div>
      </article>
    ))}
  </>
);

/**
 * A day in a few lines: the headlines that mattered most of each kind. A headline opens to show how to use it, and the
 * button turns the card into the whole day. What somebody searched for is all there, and open.
 */
function Summary({ notes, names, searched }: { notes: Note[]; names: Names; searched: boolean }) {
  const [full, show] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const kinds = KINDS.map((kind) => ({ kind, all: headlines(notes, kind) })).filter(({ all }) => all.length);
  // "1 more" would take as much room as the headline itself
  const few = (kind: Kind, n: number) => (searched || n <= HEADLINES[kind] + 1 ? n : HEADLINES[kind]);
  const hidden = kinds.some(({ kind, all }) => few(kind, all.length) < all.length);
  return (
    <div ref={card}>
      {full ? (
        <Entries notes={notes} names={names} />
      ) : (
        kinds.map(({ kind, all }) => (
          <div class="news-kind" data-kind={kind} key={kind}>
            <h3>
              <Tag kind={kind}>
                {names[kind]} <b>{all.length}</b>
              </Tag>
            </h3>
            <ul>
              {all.slice(0, few(kind, all.length)).map((note) => (
                <li key={note.id}>
                  <details open={searched}>
                    <summary>
                      {note[language.value][0]}
                      <Icon name="down" />
                    </summary>
                    <p>{note[language.value][1]}</p>
                    <GuideLink at={note.guide} />
                  </details>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      {(hidden || full) && (
        <button
          class="news-more"
          type="button"
          aria-expanded={full}
          onClick={() => {
            show(!full);
            // a long day closes far above where its button was
            if (full) card.current?.closest('.news-day')?.scrollIntoView({ block: 'start' });
          }}
        >
          {full ? t('ย่อเหลือสรุป', 'Back to the summary') : t(`อ่านครบ ${notes.length} เรื่อง`, `Read all ${notes.length}`)}
          <Icon name="down" />
        </button>
      )}
    </div>
  );
}

const Retry = ({ text, again }: { text: string; again: () => void }) => (
  <div class="news-retry" role="alert">
    {text}
    <button class="btn" type="button" onClick={again}>
      {t('ลองอีกครั้ง', 'Try again')}
    </button>
  </div>
);

export function Updates() {
  const { days, failed, files, load, retry } = useNews();
  const [view, turn] = useState<View>(() => (location.hash === '#all' ? 'all' : 'days'));
  const [steps, setSteps] = useState(1);
  const [query, search] = useState('');
  const [kind, select] = useState<Kind | 'all'>('all');
  const [month, setMonth] = useState('');
  const [away, leave] = useState(false);
  const main = useRef<HTMLElement>(null);
  const start = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLButtonElement>(null);
  const lang = language.value;
  const title = t('มีอะไรใหม่', 'What’s new');
  const preview = t('ตัวอย่างก่อนเปิดใช้', 'In preview');
  useEffect(() => {
    const before = document.title;
    document.title = `${title} · ${t('ตั้งวง', 'TangWong')}`;
    return () => {
      document.title = before;
    };
  }, [title]);
  const dates = useMemo(() => {
    const write = (options: Intl.DateTimeFormatOptions) => {
      const locale = lang === 'th' ? 'th-TH' : 'en-GB';
      const format = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'Asia/Bangkok' });
      return (day: string) => format.format(new Date(`${day}T00:00:00+07:00`));
    };
    return {
      full: write({ dateStyle: 'long' }),
      month: write({ month: 'long', year: 'numeric' }),
      short: write({ month: 'short' }),
      number: write({ day: 'numeric' }),
      weekday: write({ weekday: 'long' }),
    };
  }, [lang]);
  const names = {
    new: t('ของใหม่', 'New'),
    improved: t('ปรับปรุง', 'Improved'),
    fixed: t('แก้ปัญหา', 'Fixed'),
  };

  const term = query.trim().normalize().toLowerCase();
  const chosen = useMemo(() => choose(days ?? [], kind, month, term, lang), [days, kind, month, term, lang]);
  const count = chosen.reduce((n, day) => n + sum(day.counts), 0);
  const active = !!term || kind !== 'all' || !!month;
  // a search has looked everywhere only when every day is here
  const looking = !!term && !!days?.some((day) => !day.notes);
  const shown: Chosen[] = [];
  let room = steps * STEP.all;
  for (const day of chosen) {
    if (view === 'days' ? shown.length >= steps * STEP.days : room <= 0) break;
    shown.push(view === 'days' ? day : { ...day, notes: day.notes?.slice(0, room) });
    room -= sum(day.counts);
  }
  const more = shown.length < chosen.length || (view === 'all' && room < 0);

  const missing = looking ? [WHOLE] : [...new Set(shown.filter((day) => !day.notes).map((day) => day.file))];
  const wanted = missing.filter((file) => !files[file]).join();
  useEffect(() => {
    if (wanted) for (const file of wanted.split(',')) void load(Number(file));
  }, [wanted]);
  // the next step comes by itself a little before the end is in view, once this one is complete
  const waiting = missing.length > 0;
  useEffect(() => {
    if (!end.current || waiting || typeof IntersectionObserver !== 'function') return;
    const near = new IntersectionObserver(
      (seen) => {
        if (seen.some((entry) => entry.isIntersecting)) setSteps((n) => n + 1);
      },
      { root: main.current, rootMargin: '0px 0px 800px' },
    );
    near.observe(end.current);
    return () => near.disconnect();
  }, [more, waiting, steps, view, chosen]);
  useEffect(() => {
    if (!start.current || typeof IntersectionObserver !== 'function') return;
    const gone = new IntersectionObserver((seen) => leave(!seen.at(-1)?.isIntersecting), { root: main.current });
    gone.observe(start.current);
    return () => gone.disconnect();
  }, [!days]);

  /** Another view or filter starts from the newest day again. */
  const change = (what: () => void) => {
    what();
    setSteps(1);
  };
  // the manual of this page closes with it
  useEffect(() => () => openManual(null), []);
  const latest = days?.find((day) => day.day)?.day;
  const oldest = days?.at(-1)?.day;
  return (
    <main class="updates lobby" ref={main}>
      <OutsideHead />
      <div class="news-wrap">
        <div class="news-hero">
          <img
            width="800"
            height="220"
            src={mode.value === 'night' ? '/icons/welcome-night.png' : '/icons/welcome-garden.png'}
            alt=""
          />
          <div>
            <h1 tabIndex={-1}>{title}</h1>
            <p>{t('ดูว่าแต่ละวันเราเพิ่มอะไร และใช้ยังไง', 'See what changed each day and how to use it.')}</p>
          </div>
        </div>
        {failed ? (
          <div class="news-message" role="alert">
            <p>{t('โหลดรายการอัปเดตไม่ได้', 'Could not load updates.')}</p>
            <button class="btn" type="button" onClick={retry}>
              {t('ลองอีกครั้ง', 'Try again')}
            </button>
          </div>
        ) : !days ? (
          <p class="news-message" role="status">
            {t('กำลังโหลด…', 'Loading…')}
          </p>
        ) : (
          <>
            <div
              class="news-tabs"
              role="tablist"
              aria-label={t('มุมมอง', 'View')}
              ref={start}
              onKeyDown={(e) => {
                // the arrows move between tabs as they do in the windows of a house (useDialog)
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                const other = e.currentTarget.querySelector<HTMLElement>('[aria-selected="false"]');
                other?.focus();
                other?.click();
              }}
            >
              {(
                [
                  ['days', 'calendar', t('สรุปรายวัน', 'Daily summary')],
                  ['all', 'list', t('ทุกเรื่อง', 'Every update')],
                ] as const
              ).map(([id, icon, name]) => (
                <button
                  key={id}
                  id={`news-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={view === id}
                  aria-controls="news-list"
                  onClick={() => {
                    change(() => turn(id));
                    history.replaceState(history.state, '', id === 'all' ? '#all' : location.pathname);
                  }}
                >
                  <Icon name={icon} />
                  {name}
                </button>
              ))}
            </div>
            <div class="news-bar news-controls">
              <fieldset aria-label={t('ประเภทอัปเดต', 'Update category')}>
                {(['all', ...KINDS] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={kind === k} onClick={() => change(() => select(k))}>
                    {k === 'all' ? t('ทั้งหมด', 'All') : names[k]}
                  </button>
                ))}
              </fieldset>
              {days.length > 0 && (
                <select
                  aria-label={t('เดือนที่อัปเดต', 'Update month')}
                  value={month}
                  onChange={(e) => {
                    const { value } = e.currentTarget;
                    change(() => setMonth(value));
                  }}
                >
                  <option value="">{t('ทุกเดือน', 'All months')}</option>
                  {[...new Set(days.map((day) => period(day.day)))].map((value) => (
                    <option key={value} value={value}>
                      {value === 'preview' ? preview : dates.month(`${value}-01`)}
                    </option>
                  ))}
                </select>
              )}
              <label>
                <Icon name="search" />
                <input
                  type="search"
                  aria-label={t('ค้นหาอัปเดต', 'Search updates')}
                  placeholder={t('ค้นหาอัปเดต', 'Search updates')}
                  value={query}
                  maxLength={100}
                  onInput={(e) => {
                    const { value } = e.currentTarget;
                    change(() => search(value));
                  }}
                />
              </label>
            </div>
            <div class="news-bar news-info">
              <span role="status">
                {looking && files[WHOLE] !== 'failed'
                  ? t('กำลังค้นหาทุกวัน…', 'Searching every day…')
                  : active
                    ? count
                      ? t(`พบ ${count} รายการ`, count === 1 ? '1 result' : `${count} results`)
                      : t('ไม่พบอัปเดตที่ตรงกัน', 'No matching updates')
                    : t('เรียงจากล่าสุด · เวลาไทย', 'Newest first · Bangkok time')}
              </span>
              {active && (
                <button
                  type="button"
                  onClick={() =>
                    change(() => {
                      select('all');
                      setMonth('');
                      search('');
                    })
                  }
                >
                  {t('ล้างตัวกรอง', 'Clear filters')}
                </button>
              )}
            </div>
            {looking && files[WHOLE] === 'failed' && (
              <Retry text={t('ค้นวันก่อนหน้านี้ไม่ได้', 'Could not search the earlier days.')} again={() => load(WHOLE)} />
            )}
            {!days.length && <p class="news-message">{t('ยังไม่มีรายการอัปเดต', 'No updates yet.')}</p>}
            <div id="news-list" role="tabpanel" aria-labelledby={`news-${view}`}>
              {shown.map(({ day, counts, file, notes }) => {
                const entries = t(`${sum(counts)} เรื่อง`, sum(counts) === 1 ? '1 update' : `${sum(counts)} updates`);
                return (
                  <section class="news-day" key={day ?? 'preview'}>
                    <div class="news-date">
                      <span class="news-leaf" aria-hidden="true">
                        <b>{day ? dates.short(day) : '…'}</b>
                        <i>{day ? dates.number(day) : <Icon name="clock" />}</i>
                      </span>
                      <div>
                        <h2>{day ? <time dateTime={day}>{dates.full(day)}</time> : preview}</h2>
                        <p>{day ? `${dates.weekday(day)} · ${entries}` : entries}</p>
                      </div>
                      {day === latest && <span class="news-latest">{t('ล่าสุด', 'Latest')}</span>}
                    </div>
                    <div class="news-card" aria-busy={!notes}>
                      {view === 'days' && day && <Blocks counts={counts} names={names} />}
                      {notes ? (
                        view === 'days' ? (
                          <Summary notes={notes} names={names} searched={!!term} key={term} />
                        ) : (
                          <Entries notes={notes} names={names} />
                        )
                      ) : files[file] === 'failed' ? (
                        <Retry text={t('โหลดวันนี้ไม่ได้', 'Could not load this day.')} again={() => load(file)} />
                      ) : (
                        <p class="news-wait">{t('กำลังโหลด…', 'Loading…')}</p>
                      )}
                    </div>
                  </section>
                );
              })}
            </div>
            {more ? (
              <p class="news-message">
                <button class="btn" type="button" ref={end} disabled={waiting} onClick={() => setSteps((n) => n + 1)}>
                  {view === 'days' ? t('ดูวันก่อนหน้านี้', 'Show earlier days') : t('ดูเรื่องก่อนหน้านี้', 'Show earlier updates')}
                </button>
              </p>
            ) : (
              !active &&
              oldest && (
                <p class="news-message news-end">
                  {t(`ครบทุกวันแล้ว เริ่มจดตั้งแต่ ${dates.full(oldest)}`, `That is everything since ${dates.full(oldest)}.`)}
                </p>
              )
            )}
          </>
        )}
        <footer>
          <a href="/">{t('กลับหน้าแรก', 'Back to home')}</a>
        </footer>
      </div>
      {manualAt.value !== null && <Manual at={manualAt.value} onClose={() => openManual(null)} />}
      {away && (
        <button
          class="news-up"
          type="button"
          onClick={() => {
            main.current?.scrollTo({ top: 0 });
            main.current?.querySelector('h1')?.focus({ preventScroll: true });
          }}
        >
          <Icon name="up" />
          <span>{t('ขึ้นบนสุด', 'Back to top')}</span>
        </button>
      )}
    </main>
  );
}
