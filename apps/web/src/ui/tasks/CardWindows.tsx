import { TK_ATT_MAX, TK_VIDEO_TYPES, type TkFile } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { errorText } from '../../lib/api';
import { addTaskFile } from '../../lib/task-files';
import { focusNow, Icon, Modal } from '../common';
import {
  type Board,
  boards,
  type Card,
  COLORS,
  canAdmin,
  canEdit,
  fileInfo,
  fileUrl,
  findBoard,
  houseId,
  isImage,
  ME,
  tk,
  uploaded,
} from './data';
import { Dropdown, Menu, MenuItem, SwitchRow, say, ui, useAside } from './parts';

const n = (id: string) => Number(id);

/* The small windows a card opens: copy, move, show in one more place, cover, and the file list's pieces. */

const FILE_ACCEPT = `image/*,${TK_VIDEO_TYPES.join(',')},application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip`;
export const sizeText = (b: number) =>
  b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;

/** A hidden file input and the button that opens it: shrinks a picture, uploads, and hands back the stored file. */
export function useUpload(board: string, onDone: (f: TkFile) => void, accept = FILE_ACCEPT) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const input = (
    <input
      ref={ref}
      type="file"
      hidden
      accept={accept}
      data-testid="tk-upload"
      onChange={async (e) => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = '';
        if (!file) return;
        setBusy(true);
        try {
          const f = await addTaskFile(houseId(), n(board), file);
          uploaded.value = { ...uploaded.value, [f.id]: f };
          onDone(f);
        } catch (err) {
          say(errorText(err));
        } finally {
          setBusy(false);
        }
      }}
    />
  );
  return { input, busy, pick: () => ref.current?.click() };
}

const close = () => {
  ui.pick.value = null;
};

/** The window's foot: Cancel and the main action. */
const Foot = (p: { go: () => void; label: string; disabled?: boolean }) => (
  <div class="modal-foot">
    <button type="button" class="btn" onClick={close}>
      ยกเลิก
    </button>
    <button type="button" class="btn primary" disabled={p.disabled} onClick={p.go}>
      {p.label}
    </button>
  </div>
);

/** Boards I can put a card on, and the columns of the one chosen. With `away` it starts at another board. */
function useTarget(from: Board, startCol: string, away = false) {
  const all = boards.value.filter((x) => canEdit(x) || (x.id === from.id && !away));
  const [bid, setBid] = useState((away && all.find((x) => x.id !== from.id)?.id) || from.id);
  const [cid, setCid] = useState(startCol);
  const b = findBoard(bid) ?? from;
  useAside(b.id);
  const cur = b.cols.some((c) => c.id === cid) ? cid : b.id === from.id ? startCol : (b.cols[0]?.id ?? '');
  const boardOptions = all.map((x) => ({ v: x.id, t: x.name }));
  return {
    b,
    cur,
    same: b.id === from.id,
    boardOptions,
    colOptions: b.cols.map((c) => ({ v: c.id, t: c.name })),
    pickBoard: (id: string) => {
      setBid(id);
      setCid('');
    },
    pickCol: setCid,
  };
}

export function CopyWindow({ b: from, k }: { b: Board; k: Card }) {
  const [name, setName] = useState(k.title);
  const t = useTarget(from, k.col);
  const files = k.att.length > 0;
  const [on, setOn] = useState({
    desc: true,
    checks: true,
    labels: true,
    who: false,
    dates: false,
    files,
    cover: true,
  });
  const set = (key: keyof typeof on) => (v: boolean) => setOn({ ...on, [key]: v });
  const picture = k.cover?.type === 'img';
  // a picture cover goes only with the files; a colour cover is just a colour
  const coverOk = !!k.cover && (!picture || on.files);
  const go = () => {
    if (!t.cur) return;
    tk().copyCard(n(k.id), {
      list: n(t.cur),
      title: name.trim().slice(0, 200) || k.title,
      with: { ...on, cover: on.cover && coverOk },
    });
    close();
    say('คัดลอกการ์ดแล้ว');
  };
  return (
    <Modal open onClose={close} icon="copy" title="คัดลอกการ์ด" size="sm">
      <div class="tk-win">
        <label class="tk-field">
          ชื่อการ์ดใหม่
          <input class="tk-in" value={name} onInput={(e) => setName(e.currentTarget.value)} maxLength={200} />
        </label>
        <div class="tk-two">
          <div class="tk-field">
            บอร์ด
            <Dropdown
              label="บอร์ดปลายทาง"
              value={t.b.id}
              options={t.boardOptions}
              onPick={t.pickBoard}
              icon={<Icon name="folder" />}
            />
          </div>
          <div class="tk-field">
            คอลัมน์
            <Dropdown label="คอลัมน์ปลายทาง" value={t.cur} options={t.colOptions} onPick={t.pickCol} />
          </div>
        </div>
        <fieldset class="tk-swlist">
          <legend class="tk-faint">สิ่งที่คัดลอกไปด้วย</legend>
          <SwitchRow icon="note" label="รายละเอียด" on={on.desc} onChange={set('desc')} />
          <SwitchRow icon="checkbox" label="เช็กลิสต์" sub="ติ๊กถูกจะถูกล้าง" on={on.checks} onChange={set('checks')} />
          <SwitchRow
            icon="tag"
            label="ป้าย"
            sub={t.same ? undefined : 'ป้ายเป็นของแต่ละบอร์ด ไม่ไปด้วย'}
            on={on.labels && t.same}
            disabled={!t.same}
            onChange={set('labels')}
          />
          <SwitchRow icon="friends" label="คนรับผิดชอบ" sub="เฉพาะคนที่อยู่ในบอร์ดปลายทาง" on={on.who} onChange={set('who')} />
          <SwitchRow icon="calendar" label="วันที่" on={on.dates} onChange={set('dates')} />
          <SwitchRow
            icon="clip"
            label="ไฟล์และรูปแนบ"
            sub={files ? undefined : 'การ์ดนี้ไม่มีไฟล์แนบ'}
            on={on.files && files}
            disabled={!files}
            onChange={set('files')}
          />
          <SwitchRow
            icon="image"
            label="ปก"
            sub={!k.cover ? 'การ์ดนี้ไม่มีปก' : coverOk ? undefined : 'รูปปกไปได้เมื่อคัดลอกไฟล์และรูปแนบด้วย'}
            on={on.cover && coverOk}
            disabled={!coverOk}
            onChange={set('cover')}
          />
        </fieldset>
      </div>
      <Foot go={go} label="คัดลอก" disabled={!t.cur} />
    </Modal>
  );
}

/** Show the card in one more place, on this board or another one. */
export function MirrorWindow({ b: from, k }: { b: Board; k: Card }) {
  const t = useTarget(from, k.col, true);
  const [at, setAt] = useState('end');
  const ready = t.boardOptions.length > 0 && !!t.cur;
  const go = () => {
    if (!ready) return;
    tk().mirrorCard(n(k.id), n(t.cur), at === 'top');
    close();
    const to = t.b;
    say(
      `“${k.title}” แสดงในคอลัมน์ ${to.cols.find((c) => c.id === t.cur)?.name ?? ''}${t.same ? '' : ` ของบอร์ด “${to.name}”`} แล้ว`,
      t.same || ui.board.value === to.id
        ? undefined
        : {
            label: 'ไปดู',
            run: () => {
              ui.open.value = null;
              ui.board.value = to.id;
            },
          },
    );
  };
  return (
    <Modal open onClose={close} icon="mirror" title="ทำการ์ดเงา" size="sm">
      <div class="tk-win">
        <p class="tk-hint">
          การ์ดใบเดียวกัน แสดงได้มากกว่าหนึ่งที่ แก้จากที่ไหนก็เปลี่ยนพร้อมกันทุกที่ คนที่ไม่มีสิทธิ์ดูบอร์ด “{from.name}” จะเห็นแค่ว่ามีการ์ดล็อกอยู่
        </p>
        {t.boardOptions.length > 0 ? (
          <>
            <div class="tk-field">
              บอร์ด
              <Dropdown
                label="บอร์ดที่จะแสดง"
                value={t.b.id}
                options={t.boardOptions}
                onPick={t.pickBoard}
                icon={<Icon name="folder" />}
              />
            </div>
            <div class="tk-two">
              <div class="tk-field">
                คอลัมน์
                <Dropdown label="คอลัมน์ที่จะแสดง" value={t.cur} options={t.colOptions} onPick={t.pickCol} />
              </div>
              <div class="tk-field">
                ตำแหน่ง
                <Dropdown
                  label="ตำแหน่งในคอลัมน์"
                  value={at}
                  options={[
                    { v: 'end', t: 'ล่างสุด' },
                    { v: 'top', t: 'บนสุด' },
                  ]}
                  onPick={setAt}
                />
              </div>
            </div>
          </>
        ) : (
          <p class="tk-empty">ยังไม่มีบอร์ดที่คุณแก้ได้</p>
        )}
      </div>
      <Foot go={go} label="แสดงการ์ด" disabled={!ready} />
    </Modal>
  );
}

export function MoveWindow({ b: from, k }: { b: Board; k: Card }) {
  // another board only for the card's maker or this board's admin (the server says tk_not_allowed otherwise)
  const far = canAdmin(from) || k.createdBy === ME;
  const t = useTarget(from, k.col);
  const here = from.cards.filter((x) => x.col === k.col);
  const rest = t.b.cards.filter((x) => x.col === t.cur && x.id !== k.id);
  const mine = here.findIndex((x) => x.id === k.id) + 1;
  const [pos, setPos] = useState(String(mine));
  useEffect(() => {
    setPos(t.same && t.cur === k.col ? String(mine) : String(rest.length + 1));
  }, [t.b.id, t.cur]);
  const at = Math.min(Math.max(Number(pos) - 1, 0), rest.length);
  const go = () => {
    if (!t.cur) return;
    const before = rest[at - 1];
    tk().send({
      t: 'tk.card.move',
      id: n(k.id),
      list: n(t.cur),
      ...(at >= rest.length ? {} : { after: before ? n(before.id) : null }),
    });
    close();
    if (!t.same) {
      ui.open.value = null;
      say(`ย้ายการ์ดไปบอร์ด “${t.b.name}” แล้ว ป้ายและค่าฟิลด์ของบอร์ดนี้ไม่ไปด้วย`);
    }
  };
  return (
    <Modal open onClose={close} icon="swap" title="ย้ายการ์ด" size="sm">
      <div class="tk-win">
        {far && (
          <div class="tk-field">
            บอร์ด
            <Dropdown
              label="บอร์ดปลายทาง"
              value={t.b.id}
              options={t.boardOptions}
              onPick={t.pickBoard}
              icon={<Icon name="folder" />}
            />
          </div>
        )}
        <div class="tk-two">
          <div class="tk-field">
            คอลัมน์
            <Dropdown label="คอลัมน์" value={t.cur} options={t.colOptions} onPick={t.pickCol} />
          </div>
          <div class="tk-field">
            ลำดับ
            <Dropdown
              label="ลำดับ"
              value={String(Math.min(Number(pos), rest.length + 1))}
              options={Array.from({ length: rest.length + 1 }, (_, i) => ({
                v: String(i + 1),
                t: `${i + 1}${i === 0 ? ' (บนสุด)' : i === rest.length ? ' (ล่างสุด)' : ''}`,
              }))}
              onPick={setPos}
            />
          </div>
        </div>
        <p class="tk-hint">ลากการ์ดบนบอร์ดก็ได้ บนมือถือให้กดค้างแล้วลาก</p>
      </div>
      <Foot go={go} label="ย้าย" disabled={!t.cur} />
    </Modal>
  );
}

type Pick = { type: 'img' | 'color'; val: string } | null;

export function CoverWindow({ b, k }: { b: Board; k: Card }) {
  const size = k.cover?.size ?? 'half';
  const [sz, setSz] = useState<'half' | 'full'>(size);
  const [sel, setSel] = useState<Pick>(k.cover ? { type: k.cover.type, val: k.cover.val } : null);
  const [added, setAdded] = useState<string[]>([]);
  const imgs = [...k.att, ...added].filter((id, i, all) => all.indexOf(id) === i && isImage(fileInfo(id)));
  const up = useUpload(
    b.id,
    (f) => {
      if (k.att.length + added.length >= TK_ATT_MAX) return say('แนบได้ไม่เกิน 20 ไฟล์ต่อการ์ด');
      // the picture is attached to the card as well
      tk().editCard(n(k.id), { att: [...k.att, ...added, f.id] });
      setAdded([...added, f.id]);
      setSel({ type: 'img', val: f.id });
    },
    'image/*',
  );
  const same = (sel?.type ?? '') === (k.cover?.type ?? '') && (sel?.val ?? '') === (k.cover?.val ?? '') && sz === size;
  return (
    <Modal open onClose={close} icon="image" title="ปกการ์ด" size="sm">
      <div class="tk-win">
        <div>
          <h6>รูปที่แนบในการ์ดนี้</h6>
          {imgs.length > 0 ? (
            <fieldset class="tk-cgrid" aria-label="เลือกรูปปกจากไฟล์แนบ">
              {imgs.map((id) => {
                const on = sel?.type === 'img' && sel.val === id;
                const name = fileInfo(id)?.name ?? 'รูป';
                return (
                  <button
                    key={id}
                    type="button"
                    class="tk-cthumb"
                    aria-pressed={on}
                    aria-label={`ใช้ ${name} เป็นปก`}
                    onClick={() => setSel({ type: 'img', val: id })}
                  >
                    <img src={fileUrl(id)} alt="" />
                    {on && (
                      <span class="tk-ctick">
                        <Icon name="check" />
                      </span>
                    )}
                    <span class="tk-cname">{name}</span>
                  </button>
                );
              })}
            </fieldset>
          ) : (
            <p class="tk-hint">ยังไม่มีรูปแนบ ใช้ปุ่มด้านล่างอัปโหลดรูปใหม่ได้</p>
          )}
          <button type="button" class="btn sm" disabled={up.busy} onClick={up.pick}>
            <Icon name="plus" /> {up.busy ? 'กำลังอัปโหลด…' : 'อัปโหลดรูปใหม่'}
          </button>
          {up.input}
          <small class="tk-faint"> ย่อรูปให้พอดีและแนบเข้าการ์ดด้วย</small>
        </div>
        <div>
          <h6>หรือใช้สี</h6>
          <fieldset class="tk-swatches" aria-label="สีปก">
            {COLORS.map((c) => {
              const on = sel?.type === 'color' && sel.val === c;
              return (
                <button
                  key={c}
                  type="button"
                  class={`tk-sw${on ? ' on' : ''}`}
                  style={{ background: c }}
                  aria-label={`สี ${c}`}
                  aria-pressed={on}
                  onClick={() => setSel({ type: 'color', val: c })}
                />
              );
            })}
          </fieldset>
        </div>
        {sel && (
          <div class="tk-row">
            <fieldset class="tk-seg" aria-label="ขนาดปก">
              {(['half', 'full'] as const).map((v) => (
                <button key={v} type="button" aria-pressed={sz === v} onClick={() => setSz(v)}>
                  {v === 'half' ? 'ครึ่งการ์ด' : 'เต็มการ์ด'}
                </button>
              ))}
            </fieldset>
            <button type="button" class="btn sm ghost" onClick={() => setSel(null)}>
              <Icon name="trash" /> เอาปกออก
            </button>
          </div>
        )}
      </div>
      <Foot
        label="ใช้ปกนี้"
        disabled={same}
        go={() => {
          tk().editCard(n(k.id), { cover: sel ? { ...sel, size: sz } : null });
          close();
        }}
      />
    </Modal>
  );
}

/** Split a file name into what can be changed and the extension that stays. */
export const splitName = (name: string): [string, string] => {
  const ext = /\.[^./\\]{1,16}$/.exec(name)?.[0] ?? '';
  return [name.slice(0, name.length - ext.length), ext];
};

function FileRow({ b, k, id }: { b: Board; k: Card; id: string }) {
  const edit = canEdit(b);
  const f = fileInfo(id);
  const name = f?.name ?? 'ไฟล์แนบ';
  const img = isImage(f);
  const [renaming, setRenaming] = useState(false);
  const [stem, ext] = splitName(name);
  const [draft, setDraft] = useState(stem);
  const over = useRef(false); // Enter and the blur that follows it save once
  // the uploader or a board admin may rename (the server checks it too)
  const mayRename = edit && !!f && (f.uid === ME || canAdmin(b));
  const done = (save: boolean) => {
    if (over.current) return;
    over.current = true;
    const v = draft.trim();
    if (save && v && v !== stem) tk().renameFile(id, `${v}${ext}`);
    setRenaming(false);
  };
  return (
    <div class="tk-fitem">
      <a class="tk-fth" href={fileUrl(id)} target="_blank" rel="noopener noreferrer" aria-label={`เปิด ${name}`}>
        {img ? <img src={fileUrl(id)} alt="" loading="lazy" /> : <Icon name="note" />}
      </a>
      <span class="tk-fname">
        {renaming ? (
          <span class="tk-fren">
            <input
              class="tk-in"
              aria-label="ชื่อไฟล์ใหม่"
              value={draft}
              ref={focusNow}
              onFocus={(e) => e.currentTarget.select()}
              onInput={(e) => setDraft(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') done(true);
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  done(false);
                }
              }}
              onBlur={() => done(true)}
            />
            <span class="tk-faint">{ext}</span>
          </span>
        ) : (
          <b>{name}</b>
        )}
        <small>
          {img ? 'รูปภาพ' : 'ไฟล์'}
          {f ? ` · ${sizeText(f.size)}` : ''}
          {k.cover?.val === id ? ' · ปก' : ''}
        </small>
      </span>
      <Menu label={<Icon name="more" />} title={`เมนูไฟล์ ${name}`} class="tk-ib" right>
        {(close) => (
          <>
            <MenuItem
              icon={<Icon name="eye" />}
              onPick={() => {
                window.open(fileUrl(id), '_blank', 'noopener');
                close();
              }}
            >
              เปิดดู
            </MenuItem>
            {mayRename && (
              <MenuItem
                icon={<Icon name="pencil" />}
                onPick={() => {
                  setDraft(stem);
                  over.current = false;
                  setRenaming(true);
                  close();
                }}
              >
                เปลี่ยนชื่อ
              </MenuItem>
            )}
            {edit && img && (
              <MenuItem
                icon={<Icon name="image" />}
                onPick={() => {
                  tk().editCard(n(k.id), { cover: { type: 'img', val: id, size: k.cover?.size ?? 'half' } });
                  close();
                }}
              >
                ใช้เป็นปก
              </MenuItem>
            )}
            <MenuItem
              icon={<Icon name="down" />}
              onPick={() => {
                const a = document.createElement('a');
                a.href = `${fileUrl(id)}?dl=1`;
                a.download = name;
                a.click();
                close();
              }}
            >
              ดาวน์โหลด
            </MenuItem>
            {edit && (
              <>
                <hr />
                <MenuItem
                  danger
                  icon={<Icon name="trash" />}
                  onPick={() => {
                    tk().editCard(n(k.id), {
                      att: k.att.filter((x) => x !== id),
                      ...(k.cover?.val === id ? { cover: null } : {}),
                    });
                    close();
                  }}
                >
                  ลบไฟล์
                </MenuItem>
              </>
            )}
          </>
        )}
      </Menu>
    </div>
  );
}

/** The card's files as a list: a small picture, the name, the size and a menu at the end of the row. */
export function AttachList({ b, k }: { b: Board; k: Card }) {
  const edit = canEdit(b);
  const full = k.att.length >= TK_ATT_MAX;
  const up = useUpload(b.id, (f) => {
    tk().editCard(n(k.id), { att: [...k.att, f.id] });
    say(`แนบ ${f.name} แล้ว`);
  });
  return (
    <div class="tk-atts">
      <h6 class="tk-h6row">
        <Icon name="clip" /> ไฟล์แนบ {k.att.length > 0 && <span class="tk-faint">{k.att.length}</span>}
        <span class="tk-sp" />
        {edit && (
          <button
            type="button"
            class="btn sm ghost"
            disabled={up.busy || full}
            title={full ? `แนบครบ ${TK_ATT_MAX} ไฟล์แล้ว` : 'รูปและเอกสารไม่เกิน 10 MB วิดีโอไม่เกิน 25 MB'}
            onClick={up.pick}
          >
            <Icon name="plus" /> {up.busy ? 'กำลังอัปโหลด…' : 'แนบไฟล์'}
          </button>
        )}
      </h6>
      {up.input}
      {k.att.length === 0 ? (
        <p class="tk-hint">ยังไม่มีไฟล์แนบ วางรูปในรายละเอียดก็แนบให้เอง</p>
      ) : (
        <div class="tk-flist">
          {k.att.map((id) => (
            <FileRow key={id} b={b} k={k} id={id} />
          ))}
        </div>
      )}
    </div>
  );
}
