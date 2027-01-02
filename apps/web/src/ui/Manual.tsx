import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { language, t } from '../lib/i18n';
import { type Card, type Category, isFresh, type Part } from '../lib/manual';
import { type GuideNote, guideNews } from '../lib/updates';
import { Icon, useDialog } from './common';
import '../styles/manual.css';

const NEWS = 'news';
const NARROW = '(max-width: 760px)';
/** The icon of the real button, beside its label in a path. */
const BUTTONS: Record<string, string> = {
  ห้อง: 'house',
  เล่น: 'cards',
  นัด: 'calendar',
  งาน: 'check',
  สมาชิก: 'friends',
  'อื่น ๆ': 'more',
  เพิ่มเติม: 'more',
  แชท: 'chat',
  ไมค์: 'mic',
  กล้อง: 'cam',
  แชร์จอ: 'screen',
  คอลรวม: 'phone',
  กระดิ่ง: 'bell',
  ตั้งวง: 'cards',
  วงเกม: 'cards',
  ลีก: 'trophy',
  กิจกรรม: 'star',
  ปฏิทิน: 'calendar',
  ประชุม: 'meet',
  นัดวง: 'cards',
  บอร์ด: 'note',
  บทบาท: 'shield',
  ตั้งค่าบ้าน: 'gear',
  ตั้งค่าเสียง: 'down',
  โฟกัส: 'head',
  คู่มือ: 'help',
  ชวน: 'invite',
  ชวนเพื่อนเข้าบ้าน: 'invite',
  สมาชิกและสิทธิ์: 'friends',
  ฟอร์มและคำขอ: 'calendar',
  ปรับความดังเสียง: 'sliders',
  ป้องกันลืมปิด: 'shield',
  แพ็กเกจและการใช้งาน: 'pack',
  'แจ้ง/เสนอ': 'flag',
  มีอะไรใหม่: 'bulb',
  ความเป็นส่วนตัว: 'lock',
  แต่งบ้าน: 'pencil',
};
/** Buttons of the rail, which a phone keeps behind the menu button. */
const RAIL = ['ห้อง', 'เล่น', 'นัด', 'งาน', 'สมาชิก'];

export const plain = (parts: Part[] = []): string =>
  parts.map((p) => (typeof p === 'string' ? p : plain(p[1]))).join('');

function Mark({ text, q }: { text: string; q: string }) {
  const at = q ? text.toLowerCase().indexOf(q) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </>
  );
}

type Show = { q: string; go: (id: string) => void; path?: boolean; menu?: boolean };

const Next = () => <i class="manual-next" role="img" aria-label="→" />;

const Step = ({ label, q }: { label: string; q: string }) => (
  <b class="manual-step">
    {BUTTONS[label] && <Icon name={BUTTONS[label]} />}
    <Mark text={label} q={q} />
  </b>
);

/** Guide text as elements: never as HTML. In a path, an arrow is a chevron and a button has its icon. */
function text(parts: Part[], show: Show): ComponentChildren {
  const { q, go, path } = show;
  return parts.map((part, i) => {
    if (typeof part === 'string') {
      if (!path) return <Mark key={i} text={part} q={q} />;
      return part.split('→').map((piece, j) => [j > 0 && <Next key={j} />, <Mark key={`t${j}`} text={piece} q={q} />]);
    }
    const [kind, children, to] = part;
    if (kind === 'b') {
      if (!path || children.some((c) => typeof c !== 'string')) return <b key={i}>{text(children, show)}</b>;
      const steps = plain(children).split('→');
      return steps.map((step, j) => [
        j > 0 && <Next key={j} />,
        i === 0 &&
          j === 0 &&
          show.menu &&
          RAIL.includes(step.trim()) && [
            <b class="manual-step" key="menu">
              <Icon name="menu" />
              {t('เมนู', 'Menu')}
            </b>,
            <Next key="after-menu" />,
          ],
        <Step key={`s${j}`} label={step.trim()} q={q} />,
      ]);
    }
    if (kind === 'c') return <code key={i}>{text(children, show)}</code>;
    if (kind === 'x')
      return (
        <a key={i} href={to} target="_blank" rel="noopener noreferrer">
          {text(children, show)}
        </a>
      );
    return (
      <button key={i} type="button" class="manual-link" onClick={() => go(to!)}>
        {text(children, { ...show, path: false })}
      </button>
    );
  });
}

const Tag = ({ kind }: { kind: GuideNote['kind'] }) => (
  <em class="manual-tag" data-kind={kind}>
    {kind === 'new' ? t('ใหม่', 'New') : t('ปรับปรุง', 'Improved')}
  </em>
);

const domId = (id: string) => `manual-${id.replace('#', '--')}`;
const searchable = (card: Card, category: Category) =>
  [card.title, category.title, plain(card.from), plain(card.does), plain(card.who), plain(card.limits)]
    .join(' ')
    .toLowerCase();

/** Both languages are separate chunks: a reader fetches one. */
function useGuide() {
  const lang = language.value;
  const [loaded, set] = useState<{ lang: string; book: Category[] }>();
  const [failed, fail] = useState(false);
  useEffect(() => {
    let on = true;
    fail(false);
    (lang === 'en' ? import('virtual:guide-en') : import('virtual:guide-th')).then(
      (m) => on && set({ lang, book: m.default }),
      () => on && fail(true),
    );
    return () => {
      on = false;
    };
  }, [lang]);
  return { book: loaded?.lang === lang ? loaded.book : undefined, failed };
}

function useNews() {
  const [news, set] = useState<GuideNote[]>([]);
  useEffect(() => {
    const stop = new AbortController();
    // without the list the manual only lacks its labels
    guideNews(stop.signal).then(set, () => {});
    return () => stop.abort();
  }, []);
  return news;
}

export function Manual({ at, onClose }: { at: string; onClose: () => void }) {
  const dialog = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useDialog(dialog, true, onClose);
  const { book, failed } = useGuide();
  const news = useNews();
  const [narrow, setNarrow] = useState(() => matchMedia(NARROW).matches);
  useEffect(() => {
    const media = matchMedia(NARROW);
    const change = () => setNarrow(media.matches);
    media.addEventListener?.('change', change);
    return () => media.removeEventListener?.('change', change);
  }, []);
  const [chosen, choose] = useState(at.split('#')[0] || 'start');
  /** A phone shows the categories first, unless a window asked for its own card. */
  const [index, showIndex] = useState(!at);
  const [query, search] = useState('');
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(at.includes('#') ? [at] : []));
  const [target, aim] = useState(at.includes('#') ? at : '');
  const q = query.trim().toLowerCase();

  useEffect(() => {
    if (!book || !target) return;
    const card = dialog.current?.querySelector<HTMLElement>(`#${domId(target)}`);
    card?.scrollIntoView?.({ block: 'start' });
    card?.querySelector('button')?.focus({ preventScroll: true });
  }, [book, target]);

  const go = (id: string) => {
    const [category] = id.split('#');
    choose(category!);
    showIndex(false);
    search('');
    setOpen(new Set(id.includes('#') ? [id] : []));
    aim(id.includes('#') ? id : '');
    content.current?.scrollTo?.(0, 0);
  };
  const toggle = (id: string) => {
    const next = new Set(open);
    if (!next.delete(id)) next.add(id);
    setOpen(next);
  };

  const all = book?.flatMap((category) => category.items.map((card) => ({ card, category }))) ?? [];
  const found = q
    ? all
        .filter(({ card, category }) => searchable(card, category).includes(q))
        .sort((a, b) => +b.card.title.toLowerCase().includes(q) - +a.card.title.toLowerCase().includes(q))
    : [];
  const type = (value: string) => {
    search(value);
    aim('');
    const next = value.trim().toLowerCase();
    // a card whose title does not show why it matched opens
    setOpen(
      new Set(
        next
          ? all
              .filter(({ card }) => !card.title.toLowerCase().includes(next))
              .filter(({ card, category }) => searchable(card, category).includes(next))
              .map(({ card }) => card.id)
          : [],
      ),
    );
    content.current?.scrollTo?.(0, 0);
  };

  /** A card's label: new wins over improved. */
  const tags = new Map<string, GuideNote['kind']>();
  for (const note of news) if (isFresh(note.day) && tags.get(note.guide) !== 'new') tags.set(note.guide, note.kind);

  const detail = !narrow || !index || !!q;
  const category = book?.find((c) => c.id === chosen);

  const draw = (card: Card, from?: Category) => {
    const shown = open.has(card.id);
    const tag = tags.get(card.id);
    const show: Show = { q, go };
    return (
      <article class="manual-card" id={domId(card.id)} key={card.id} data-here={target === card.id || undefined}>
        <button type="button" class="manual-head" aria-expanded={shown} onClick={() => toggle(card.id)}>
          <span>
            <b>
              <Mark text={card.title} q={q} />
              {tag && <Tag kind={tag} />}
            </b>
            {from && <small>{from.title}</small>}
          </span>
          <Icon name="down" />
        </button>
        <dl>
          <dt>{t('เข้าจาก', 'Open from')}</dt>
          <dd>{text(card.from, { ...show, path: true, menu: narrow })}</dd>
          {shown &&
            (
              [
                ['does', t('ทำอะไรได้', 'What it does')],
                ['who', t('ใครใช้ได้', 'Who can use it')],
                ['limits', t('ข้อจำกัด', 'Limits')],
              ] as const
            ).map(
              ([block, name]) =>
                card[block] && [<dt key={`${block}-t`}>{name}</dt>, <dd key={block}>{text(card[block], show)}</dd>],
            )}
        </dl>
      </article>
    );
  };

  const row = (id: string, icon: string, title: string, count: number) => (
    <button
      key={id}
      type="button"
      aria-current={detail && !q && chosen === id ? 'page' : undefined}
      onClick={() => go(id)}
    >
      <Icon name={icon} />
      <span>{title}</span>
      <small>{count}</small>
    </button>
  );

  const newsTitle = t('มีอะไรใหม่', 'What’s new');
  const updates = () => (
    <>
      <h3>{newsTitle}</h3>
      <div class="manual-news">
        {news.map((note) => {
          const where = all.find(({ card }) => card.id === note.guide);
          if (!where) return null;
          return (
            <button type="button" key={note.id} onClick={() => go(note.guide)}>
              <span>
                <b>{note[language.value]}</b>
                <small>
                  {where.category.title} · {where.card.title}
                </small>
              </span>
              {isFresh(note.day) && <Tag kind={note.kind} />}
              <Icon name="chev" />
            </button>
          );
        })}
      </div>
      <a class="manual-more" href="/updates" target="_blank" rel="noopener noreferrer">
        {t('ดูรายการอัปเดตทั้งหมด', 'See every update')}
      </a>
    </>
  );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop is not a control
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape handler covers keyboard users
    <div
      class="modal-wrap manual-wrap"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialog}
        class="manual"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t('คู่มือ', 'Manual')}
        lang={language.value}
      >
        <header>
          {narrow && !index && !q ? (
            <button
              type="button"
              class="icon-btn"
              aria-label={t('กลับไปหมวดทั้งหมด', 'Back to all categories')}
              onClick={() => showIndex(true)}
            >
              <Icon name="back" />
            </button>
          ) : (
            <Icon name="help" />
          )}
          <h2>{t('คู่มือ', 'Manual')}</h2>
          <button type="button" class="icon-btn" aria-label={t('ปิดคู่มือ', 'Close the manual')} onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        <div class="manual-search">
          <Icon name="search" />
          <input
            aria-label={t('ค้นหาในคู่มือ', 'Search the manual')}
            placeholder={t('ค้นหา เช่น แชร์จอ ใบลา', 'Search, e.g. share screen')}
            value={query}
            maxLength={100}
            autoComplete="off"
            onInput={(e) => type(e.currentTarget.value)}
          />
          {query && (
            <button type="button" class="icon-btn" aria-label={t('ล้างคำค้น', 'Clear')} onClick={() => type('')}>
              <Icon name="close" />
            </button>
          )}
        </div>
        <div class="manual-body">
          {book && (!narrow || !detail) && (
            <nav aria-label={t('หมวดคู่มือ', 'Categories')}>
              {row(NEWS, 'bulb', newsTitle, news.length)}
              {book.map((c) => row(c.id, c.icon, c.title, c.items.length))}
            </nav>
          )}
          {!book ? (
            <p class="manual-wait" role={failed ? 'alert' : 'status'}>
              {failed
                ? t('โหลดคู่มือไม่ได้ ตรวจการเชื่อมต่อแล้วโหลดหน้าใหม่', 'Could not load the manual. Reload the page.')
                : t('กำลังโหลด…', 'Loading…')}
            </p>
          ) : (
            detail && (
              <div class="manual-page" ref={content}>
                {q ? (
                  <>
                    <h3>
                      <output>
                        {found.length
                          ? t(`พบ ${found.length} เรื่อง`, `${found.length} found`)
                          : t('ไม่พบเรื่องนี้', 'Nothing found')}
                      </output>
                    </h3>
                    {!found.length && (
                      <p>
                        {t(
                          'ลองใช้คำสั้นลง หรือถามเราที่ อื่น ๆ แล้วเลือกแจ้ง/เสนอ',
                          'Try a shorter word, or ask us: อื่น ๆ (more), then แจ้ง/เสนอ (report).',
                        )}
                      </p>
                    )}
                    {found.map(({ card, category }) => draw(card, category))}
                  </>
                ) : chosen === NEWS ? (
                  updates()
                ) : (
                  category && (
                    <>
                      <h3>{category.title}</h3>
                      {category.items.map((card) => draw(card))}
                    </>
                  )
                )}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
