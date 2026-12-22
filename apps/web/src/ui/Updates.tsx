import { useEffect, useMemo, useState } from 'preact/hooks';
import * as v from 'valibot';
import { language, t } from '../lib/i18n';
import { mode } from '../lib/store';
import { Icon } from './common';
import { LanguagePicker, ThemeSelect } from './DisplayOptions';
import '../styles/updates.css';

const kinds = ['new', 'improved', 'fixed'] as const;
const copy = v.tuple([v.string(), v.string()]);
const feed = v.array(
  v.object({
    id: v.string(),
    day: v.nullable(v.pipe(v.string(), v.isoDate())),
    kind: v.picklist(kinds),
    th: copy,
    en: copy,
  }),
);
type Note = v.InferOutput<typeof feed>[number];
type Filter = Note['kind'] | 'all';

function useUpdates() {
  const [notes, set] = useState<Note[]>();
  const [failed, fail] = useState(false);
  const [attempt, tryAgain] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 10000);
    let active = true;
    async function load() {
      try {
        const response = await fetch('/updates.json', {
          signal: abort.signal,
          cache: 'no-store',
          credentials: 'omit',
          mode: 'same-origin',
          redirect: 'error',
        });
        if (!response.ok) throw Error();
        const data = v.parse(feed, await response.json());
        if (active) set(data.sort((a, b) => (b.day ?? '9999-99-99').localeCompare(a.day ?? '9999-99-99')));
      } catch {
        if (active) fail(true);
      } finally {
        clearTimeout(timeout);
      }
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timeout);
      abort.abort();
    };
  }, [attempt]);
  return {
    notes,
    failed,
    retry: () => {
      fail(false);
      tryAgain((n) => n + 1);
    },
  };
}

export function Updates() {
  const { notes, failed, retry } = useUpdates();
  const [query, search] = useState('');
  const [kind, select] = useState<Filter>('all');
  const [month, setMonth] = useState('');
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
  const [date, monthName] = useMemo(() => {
    const locale = lang === 'th' ? 'th-TH' : 'en-GB';
    const timeZone = 'Asia/Bangkok';
    return [
      new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone }),
      new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone }),
    ] as const;
  }, [lang]);
  const categories = {
    all: t('ทั้งหมด', 'All'),
    new: t('ของใหม่', 'New'),
    improved: t('ปรับปรุง', 'Improved'),
    fixed: t('แก้ปัญหา', 'Fixed'),
  };
  const term = query.trim().normalize().toLowerCase();
  const months = new Set<string>();
  const groups = new Map<string | null, Note[]>();
  let count = 0;
  for (const note of notes ?? []) {
    const period = note.day?.slice(0, 7) ?? 'preview';
    months.add(period);
    if (month && period !== month) continue;
    if (kind !== 'all' && kind !== note.kind) continue;
    if (term && !note[lang].join(' ').normalize().toLowerCase().includes(term)) continue;
    const group = groups.get(note.day) ?? [];
    group.push(note);
    groups.set(note.day, group);
    count++;
  }
  const active = !!term || kind !== 'all' || !!month;
  const latest = notes?.find((n) => n.day)?.day;
  return (
    <main class="updates lobby">
      <header>
        <div class="news-wrap news-bar">
          <a href="/" class="welcome-brand" aria-label={t('กลับหน้าแรก', 'Back to home')}>
            <img width="40" height="40" src="/icons/welcome-house.png" alt="" />
            {t('ตั้งวง', 'TangWong')}
          </a>
          <div class="display-options">
            <LanguagePicker />
            <ThemeSelect />
          </div>
        </div>
      </header>
      <div class="news-wrap">
        <div class="news-hero">
          <img
            width="800"
            height="220"
            src={mode.value === 'night' ? '/icons/welcome-night.png' : '/icons/welcome-garden.png'}
            alt=""
          />
          <div>
            <h1>{title}</h1>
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
        ) : !notes ? (
          <p class="news-message" role="status">
            {t('กำลังโหลด…', 'Loading…')}
          </p>
        ) : (
          <>
            <div class="news-bar news-controls">
              <fieldset aria-label={t('ประเภทอัปเดต', 'Update category')}>
                {(['all', ...kinds] as const).map((k) => (
                  <button key={k} type="button" aria-pressed={kind === k} onClick={() => select(k)}>
                    {categories[k]}
                  </button>
                ))}
              </fieldset>
              {months.size > 0 && (
                <select
                  aria-label={t('เดือนที่อัปเดต', 'Update month')}
                  value={month}
                  onChange={(e) => setMonth(e.currentTarget.value)}
                >
                  <option value="">{t('ทุกเดือน', 'All months')}</option>
                  {[...months].map((period) => (
                    <option key={period} value={period}>
                      {period === 'preview' ? preview : monthName.format(new Date(`${period}-01`))}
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
                  onInput={(e) => search(e.currentTarget.value)}
                />
              </label>
            </div>
            <div class="news-bar news-info">
              <span role="status">
                {active
                  ? count
                    ? t(`พบ ${count} รายการ`, count === 1 ? '1 result' : `${count} results`)
                    : t('ไม่พบอัปเดตที่ตรงกัน', 'No matching updates')
                  : t('เรียงจากล่าสุด · เวลาไทย', 'Newest first · Bangkok time')}
              </span>
              {active && (
                <button
                  type="button"
                  onClick={() => {
                    select('all');
                    setMonth('');
                    search('');
                  }}
                >
                  {t('ล้างตัวกรอง', 'Clear filters')}
                </button>
              )}
            </div>
            {!notes.length && <p class="news-message">{t('ยังไม่มีรายการอัปเดต', 'No updates yet.')}</p>}
            {[...groups].map(([day, items]) => (
              <section class="news-day" key={day ?? 'preview'}>
                <h2>
                  {day ? <time dateTime={day}>{date.format(new Date(`${day}T00:00:00+07:00`))}</time> : preview}
                  {day === latest && <span>{t('ล่าสุด', 'Latest')}</span>}
                </h2>
                <div>
                  {items.map((note) => (
                    <article key={note.id} data-kind={note.kind}>
                      <span class="news-tag">
                        <Icon name={note.kind === 'new' ? 'star' : note.kind === 'improved' ? 'bulb' : 'check'} />
                        {categories[note.kind]}
                      </span>
                      <div>
                        <h3>{note[lang][0]}</h3>
                        <p>{note[lang][1]}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </>
        )}
        <footer>
          <a href="/">{t('กลับหน้าแรก', 'Back to home')}</a>
        </footer>
      </div>
    </main>
  );
}
