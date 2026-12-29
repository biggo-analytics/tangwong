import { TK_MAX_LINKS, TK_TITLE_MAX, TK_URL_MAX, type TkLink } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { Icon } from '../common';
import { type Board, type Card, canAdmin, canEdit, findBoard, ME, tk } from './data';
import { parseTaskParam } from './link';
import { Menu, MenuItem, say, ui } from './parts';

/* The links of a card: pages elsewhere, or other cards of this house, which open here. */

const urlOf = (raw: string): URL | null => {
  const t = raw.trim();
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`);
    return /^https?:$/.test(u.protocol) && (u.hostname.includes('.') || u.hostname === 'localhost') ? u : null;
  } catch {
    return null;
  }
};
/** What a link shows without a name: the page's address, short enough to read. */
const plain = (u: URL | null, raw: string) =>
  u ? `${u.hostname.replace(/^www\./, '')}${decodeSafe(u.pathname).replace(/\/$/, '')}` : raw;
const decodeSafe = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

function Row({ b, l }: { b: Board; l: TkLink }) {
  const [name, setName] = useState<string | null>(null);
  const edit = canEdit(b);
  const mine = edit && (l.uid === ME || canAdmin(b));
  const u = urlOf(l.url);
  // a card of this house: the link opens it here
  const to =
    u && u.origin === location.origin && u.pathname === location.pathname
      ? parseTaskParam(u.searchParams.get('task'))
      : null;
  const card = to && findBoard(String(to.board))?.cards.find((k) => k.id === String(to.card));
  const title = l.name || card?.title || plain(u, l.url);
  if (name !== null)
    return (
      <form
        class="tk-fitem"
        onSubmit={(e) => {
          e.preventDefault();
          tk().send({ t: 'tk.link.edit', id: l.id, name: name.trim() });
          setName(null);
        }}
      >
        <input
          class="tk-in"
          aria-label="ชื่อลิงก์"
          placeholder={plain(u, l.url)}
          maxLength={TK_TITLE_MAX}
          // biome-ignore lint/a11y/noAutofocus: it replaces the name just pressed
          autoFocus
          value={name}
          onInput={(e) => setName(e.currentTarget.value)}
        />
        <button type="submit" class="btn sm primary">
          บันทึก
        </button>
        <button type="button" class="btn sm" onClick={() => setName(null)}>
          ยกเลิก
        </button>
      </form>
    );
  return (
    <div class="tk-fitem">
      <span class="tk-fth">
        <Icon name={to ? 'cards' : 'link'} />
      </span>
      <span class="tk-fname">
        {to ? (
          <button type="button" class="tk-lnk" onClick={() => tk().goTo(to.board, to.card)}>
            {title}
          </button>
        ) : (
          <a href={u?.href} target="_blank" rel="noopener noreferrer nofollow">
            {title}
          </a>
        )}
        <small>{to ? (findBoard(String(to.board))?.name ?? 'การ์ดในบ้านนี้') : u?.hostname}</small>
      </span>
      <Menu label={<Icon name="more" />} title={`เมนูลิงก์ ${title}`} class="tk-ib" right>
        {(close) => (
          <>
            <MenuItem
              icon={<Icon name="copy" />}
              onPick={() => {
                close();
                navigator.clipboard?.writeText(l.url).then(
                  () => say('คัดลอกลิงก์แล้ว'),
                  () => say(l.url),
                );
              }}
            >
              คัดลอกลิงก์
            </MenuItem>
            {edit && (
              <MenuItem
                icon={<Icon name="pencil" />}
                onPick={() => {
                  close();
                  setName(l.name);
                }}
              >
                เปลี่ยนชื่อ
              </MenuItem>
            )}
            {mine && (
              <MenuItem
                danger
                icon={<Icon name="trash" />}
                onPick={() => {
                  close();
                  tk().send({ t: 'tk.link.del', id: l.id });
                }}
              >
                ลบลิงก์
              </MenuItem>
            )}
          </>
        )}
      </Menu>
    </div>
  );
}

export function Links({ b, k }: { b: Board; k: Card }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const adding = ui.pick.value === 'link';
  if (!k.links.length && !adding) return null;
  const u = urlOf(url);
  const close = () => {
    ui.pick.value = null;
    setUrl('');
    setName('');
  };
  return (
    <section>
      <h6 class="tk-h6row">
        <Icon name="link" /> ลิงก์ {k.links.length > 0 && <span class="tk-faint">{k.links.length}</span>}
        <span class="tk-sp" />
        {canEdit(b) && !adding && k.links.length < TK_MAX_LINKS && (
          <button type="button" class="btn sm ghost" onClick={() => (ui.pick.value = 'link')}>
            <Icon name="plus" /> เพิ่มลิงก์
          </button>
        )}
      </h6>
      {k.links.length > 0 && (
        <div class="tk-flist">
          {k.links.map((l) => (
            <Row key={l.id} b={b} l={l} />
          ))}
        </div>
      )}
      {adding && (
        <form
          class="tk-linkadd"
          onSubmit={(e) => {
            e.preventDefault();
            if (!u) return;
            tk().send({
              t: 'tk.link.add',
              card: Number(k.id),
              url: u.href,
              ...(name.trim() ? { name: name.trim() } : {}),
            });
            close();
          }}
        >
          <input
            class="tk-in"
            type="text"
            inputMode="url"
            aria-label="ที่อยู่ลิงก์"
            placeholder="วางลิงก์ที่นี่ เช่น https://…"
            maxLength={TK_URL_MAX}
            // biome-ignore lint/a11y/noAutofocus: the person just asked for this box
            autoFocus
            value={url}
            onInput={(e) => setUrl(e.currentTarget.value)}
          />
          <input
            class="tk-in"
            aria-label="ชื่อที่แสดง"
            placeholder="ชื่อที่แสดง (เว้นว่างได้)"
            maxLength={TK_TITLE_MAX}
            value={name}
            onInput={(e) => setName(e.currentTarget.value)}
          />
          <span class="tk-row">
            <button type="submit" class="btn sm primary" disabled={!u}>
              เพิ่ม
            </button>
            <button type="button" class="btn sm" onClick={close}>
              ยกเลิก
            </button>
            {url.trim() && !u && <small class="tk-error">ลิงก์นี้ไม่ถูกต้อง</small>}
          </span>
        </form>
      )}
    </section>
  );
}
