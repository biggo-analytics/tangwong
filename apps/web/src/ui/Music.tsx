import '../styles/music.css';
import {
  MUSIC_ADD_MANY_MAX,
  MUSIC_MAX_QUEUE,
  type MusicTrack,
  type MusicVideo,
  musicClock,
  musicThumb,
  musicUpcoming,
  parseYouTubeId,
  parseYouTubePlaylistId,
} from '@tangwong/protocol';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { covering } from '../lib/cover';
import { covered } from '../lib/covered';
import type { OutMsg } from '../lib/house';
import type { Corner, MusicPlayer } from '../lib/music';
import { me, toast } from '../lib/store';
import { useVisibleTick, visibleInterval } from '../lib/visible-tick';
import { ensurePerson } from '../world/people';
import { Icon, Portrait, useOutsideClose } from './common';

/*
 * เพลงในบ้าน, the screens: the card in the side panel, the full panel (queue, controls, adding songs) and the one
 * player element (MusicHost) that sits in the panel while it is open and floats in a corner of the map when it is
 * closed. The player is moved with CSS only, never rebuilt, so the sound does not restart.
 */

const send = (m: MusicPlayer, msg: OutMsg) => m.house.send(msg);
/** How long the time bar rests before a drag on it is sent as a jump. */
const SEEK_REST_MS = 350;

const ICONS: Record<string, string> = {
  next: 'M6 5l9 7-9 7zM17 5v14',
  prev: 'M18 5l-9 7 9 7zM7 5v14',
  shuffle: 'M4 7h3l10 10h3M4 17h3l10-10h3M17 4l3 3-3 3M17 14l3 3-3 3',
  repeat: 'M5 11V9a2 2 0 0 1 2-2h12l-3-3M19 13v2a2 2 0 0 1-2 2H5l3 3',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  top: 'M6 5h12M6 15l6-6 6 6',
  bottom: 'M6 19h12M6 9l6 6 6-6',
  queueAdd: 'M4 7h10M4 12h10M4 17h6M18 14v6M15 17h6',
};
/** Set by the card's "add a song" button: the add box takes the focus once the panel shows it. */
let focusAddOnOpen = false;
function MIcon({ name, size = 18 }: { name: keyof typeof ICONS; size?: number }) {
  const filled = name === 'next' || name === 'prev';
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      stroke-width={name === 'grip' ? 3 : 2}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Each carries the white initial at 4.5:1 or more. */
const HUES = ['#c23580', '#6a55d6', '#a85a12', '#0d7d7d', '#2f6fc4', '#b4503a'];
/** A round initial in a colour that follows the person's uid. */
function Dot({ uid, name }: { uid: string; name: string }) {
  let h = 0;
  for (const ch of uid) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span class="mu-av" style={{ background: HUES[h % HUES.length] }} aria-hidden="true">
      {[...name][0] ?? '?'}
    </span>
  );
}

/** The current song when the person pressed (next, previous and seek do nothing if it changed meanwhile). */
const seen = (music: MusicPlayer) => {
  const cur = music.house.music.peek()?.st.cur;
  return cur == null ? {} : { id: cur };
};

function Thumb({ vid, class: cls }: { vid: string; class?: string }) {
  return (
    <span class={`mu-th ${cls ?? ''}`}>
      <img
        src={musicThumb(vid)}
        alt=""
        referrerpolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={(e) => (e.currentTarget.style.display = 'none')}
      />
    </span>
  );
}

/** The seek bar of the house song (panel and card): where it is being dragged to, and the jump once it rests. */
function useSeek(music: MusicPlayer) {
  /** Where the bar is being dragged to (seconds), until it is let go. */
  const [seekTo, setSeekTo] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seekNow = (sec: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setSeekTo(null);
    send(music, { t: 'music.seek', ms: sec * 1000, ...seen(music) });
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return {
    seekTo,
    seekInput: (e: Event) => {
      const sec = Number((e.target as HTMLInputElement).value);
      setSeekTo(sec);
      // the jump goes out once the bar rests a moment, so a drag does not send every step (and a missed
      // "change" event never leaves the bar stuck)
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => seekNow(sec), SEEK_REST_MS);
    },
    seekChange: (e: Event) => seekNow(Number((e.target as HTMLInputElement).value)),
  };
}

/** Pixel faces of the people listening, a few overlapped and the rest as "+N"; the names show on hover. */
function Faces({ music, max = 4 }: { music: MusicPlayer; max?: number }) {
  const who = music.house.musicWho.value;
  const roster = music.house.roster.value;
  const self = me.value;
  const people = who.flatMap((uid) => {
    if (uid === music.house.uid && self) return [{ uid, name: 'คุณ', look: self.look, real: self.name }];
    const p = roster.find((r) => r.uid === uid);
    return p ? [{ uid, name: p.name, look: p.look, real: p.name }] : [];
  });
  const shown = people.slice(0, max);
  const more = who.length - shown.length;
  return (
    <span class="mu-faces" title={people.map((p) => p.name).join(', ')}>
      {shown.map((p) => (
        <Portrait key={p.uid} pid={ensurePerson(p.uid, p.real, p.look)} />
      ))}
      <span class="mu-fn">{more > 0 ? `+${more} ฟังอยู่` : `ฟังอยู่ ${who.length} คน`}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------------------------------------
// the card in the side panel
// ---------------------------------------------------------------------------------------------------------

/** The small player that opens from the rail's ♪ button while the side panel is folded: title, progress, prev / play / next. */
export function MiniMusic({
  music,
  onClose,
  onOpenPanel,
}: {
  music: MusicPlayer;
  onClose: () => void;
  onOpenPanel: () => void;
}) {
  const st = music.house.music.value?.st;
  const cur = music.now();
  const track = cur?.track;
  useVisibleTick(cur?.playing ? 1000 : null);
  useOutsideClose(true, onClose, '.mu-mini, .rail-music');
  const frac = track?.dur && cur ? Math.min(1, cur.pos / track.dur) : 0;
  return (
    <div class="mu-mini" role="dialog" aria-label="เพลงของบ้าน" data-mini-music>
      {st && track ? (
        <>
          <div class="mu-mini-t">
            <b title={track.title}>{track.title}</b>
            <span>{track.channel}</span>
          </div>
          <div class="mu-mini-bar" style={{ '--fill': `${Math.round(frac * 100)}%` }}>
            <i />
          </div>
          <div class="mu-mini-ctl">
            <button
              type="button"
              class="mu-ib"
              aria-label="เพลงก่อนหน้า"
              onClick={() => send(music, { t: 'music.prev', ...seen(music) })}
            >
              <MIcon name="prev" />
            </button>
            <button
              type="button"
              class="mu-ib p"
              aria-label={st.playing ? 'หยุดเพลงทั้งบ้าน' : 'เล่นเพลงทั้งบ้านต่อ'}
              onClick={() => send(music, { t: 'music.play', on: !st.playing })}
            >
              <Icon name={st.playing ? 'pause' : 'play'} />
            </button>
            <button
              type="button"
              class="mu-ib"
              aria-label="เพลงถัดไป"
              onClick={() => send(music, { t: 'music.next', ...seen(music) })}
            >
              <MIcon name="next" />
            </button>
          </div>
        </>
      ) : (
        <div class="mu-mini-t">
          <b>ยังไม่มีเพลง</b>
          <span>เปิดแผงเพลงเพื่อเพิ่มเพลงเข้าคิว</span>
        </div>
      )}
      <button type="button" class="mu-mini-open" onClick={onOpenPanel}>
        เปิดแผงเพลงเต็ม
      </button>
    </div>
  );
}

export function MusicCard({ music, onOpen }: { music: MusicPlayer; onOpen: () => void }) {
  const st = music.house.music.value?.st;
  const cur = music.now();
  const track = cur?.track;
  useVisibleTick(cur?.playing ? 1000 : null);
  const mine = music.listening.value;
  const { seekTo, seekInput, seekChange } = useSeek(music);
  if (!st || !track)
    return (
      <button type="button" class="mu-card empty" onClick={onOpen}>
        <span class="mu-th empty">
          <Icon name="head" />
        </span>
        <span class="mu-t">
          <b>เปิดเพลงให้บ้าน</b>
          <span>ค้นหาหรือวางลิงก์ YouTube</span>
        </span>
      </button>
    );
  const frac = track.dur && cur ? Math.min(1, cur.pos / track.dur) : 0;
  const n = music.house.musicWho.value.length;
  const playBtns = (
    <span class="mu-ctl">
      <button
        type="button"
        class="mu-ib p"
        aria-label={st.playing ? 'หยุดเพลงทั้งบ้าน' : 'เล่นเพลงทั้งบ้านต่อ'}
        onClick={() => send(music, { t: 'music.play', on: !st.playing })}
      >
        <Icon name={st.playing ? 'pause' : 'play'} />
      </button>
      <button
        type="button"
        class="mu-ib"
        aria-label="เพลงถัดไป"
        onClick={() => send(music, { t: 'music.next', ...seen(music) })}
      >
        <MIcon name="next" />
      </button>
      <button
        type="button"
        class="mu-qadd"
        aria-label="เพิ่มเพลงเข้าคิว"
        title="เพิ่มเพลงเข้าคิว"
        onClick={() => {
          // the panel may be open already (its add box then takes the focus straight away)
          const box = document.querySelector<HTMLInputElement>('#mu-panel .mu-add input');
          if (box) box.focus();
          else {
            focusAddOnOpen = true;
            music.panelOpen.value = true;
          }
        }}
      >
        <MIcon name="queueAdd" size={18} />
      </button>
    </span>
  );
  // while I listen the card grows and the player itself sits in it (MusicHost lays the player over #mu-card-slot)
  if (mine) {
    return (
      <div class="mu-card on big">
        <div id="mu-card-slot" class="mu-cslot" />
        <div class="mu-crow">
          <button type="button" class="mu-open" onClick={onOpen} aria-label={`เปิดแผงเพลงในบ้าน: ${track.title}`}>
            <span class="mu-t">
              <b title={track.title}>{track.title}</b>
              <span>{track.channel}</span>
            </span>
          </button>
          {playBtns}
        </div>
        <div class="mu-ctime">
          <span>{musicClock(seekTo ?? cur?.pos ?? 0)}</span>
          <span class="mu-cseek">
            <input
              type="range"
              class="mu-seek"
              aria-label="เลื่อนเวลาในเพลง (ทั้งบ้าน)"
              min={0}
              max={track.dur ?? 1}
              step={1}
              disabled={!track.dur}
              value={seekTo ?? Math.round(cur?.pos ?? 0)}
              style={{ '--fill': `${Math.round((seekTo !== null && track.dur ? seekTo / track.dur : frac) * 100)}%` }}
              onInput={seekInput}
              onChange={seekChange}
            />
            {seekTo !== null && track.dur ? (
              <em style={{ left: `${(seekTo / track.dur) * 100}%` }}>{musicClock(seekTo)}</em>
            ) : null}
          </span>
          <span>{track.dur ? musicClock(track.dur) : '--:--'}</span>
        </div>
        <div class="mu-cwho">
          <Faces music={music} />
          <button type="button" class="mu-leave" onClick={() => music.listen(false)}>
            เลิกฟัง
          </button>
        </div>
      </div>
    );
  }
  const sub = st.playing ? (n > 0 ? `บ้านเปิดเพลงอยู่ · ${n} คนฟัง` : 'บ้านเปิดเพลงอยู่ · ยังไม่มีคนฟัง') : 'บ้านหยุดเพลงไว้';
  return (
    <div class="mu-card off">
      <button type="button" class="mu-open" onClick={onOpen} aria-label={`เปิดแผงเพลงในบ้าน: ${track.title}`}>
        <Thumb vid={track.vid} />
        <span class="mu-t">
          <b>{track.title}</b>
          <span>{sub}</span>
        </span>
      </button>
      <button type="button" class="mu-join" onClick={() => music.listen(true)}>
        <Icon name="head" />
        ฟังด้วย
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// the full panel
// ---------------------------------------------------------------------------------------------------------

/**
 * A song dropped at a place of the list the person sees takes the place of the song shown there (sent as that song's
 * id, so a song that ends meanwhile does not shift it).
 */
function useQueueMoves(music: MusicPlayer, upcoming: MusicTrack[]) {
  return (id: number, place: number) => {
    const target = upcoming[place];
    if (!target || target.id === id) return;
    send(music, { t: 'music.move', id, onto: target.id });
  };
}

/** The nearest ancestor that scrolls (the queue box, or the whole panel on a short window). */
function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let n = el?.parentElement; n; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY;
    if ((y === 'auto' || y === 'scroll') && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}
/** How close to the top or bottom edge of the list (px) a drag starts scrolling it, and the fastest it goes (px a millisecond, so a slow or late frame scrolls as far as its time says). */
const EDGE = 56;
const EDGE_SPEED = 1.1;
/** The longest time one frame counts for (ms), so a stalled frame cannot throw the list a long way. */
const MAX_FRAME = 100;

function Queue({ music, upcoming }: { music: MusicPlayer; upcoming: MusicTrack[] }) {
  const move = useQueueMoves(music, upcoming);
  const ref = useRef<HTMLUListElement>(null);
  /** Each row's top and bottom, measured from the top of the scrolling content, so they stay true while it scrolls. */
  const rects = useRef<{ top: number; bottom: number }[]>([]);
  const scroller = useRef<HTMLElement | null>(null);
  const lastY = useRef(0);
  const frame = useRef(0);
  const lastT = useRef(0);
  /** A song being dragged and the order of the list while it is. */
  const [drag, setDrag] = useState<{ id: number; order: number[] } | null>(null);
  const dragNow = useRef(drag);
  dragNow.current = drag;
  const idsNow = useRef<number[]>([]);
  const rows = drag
    ? drag.order.map((id) => upcoming.find((t) => t.id === id)).filter((t): t is MusicTrack => Boolean(t))
    : upcoming;
  const ids = upcoming.map((t) => t.id);
  idsNow.current = ids;

  const stopScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    lastT.current = 0;
  };
  useEffect(
    () => () => {
      stopScroll();
      watching.current?.();
    },
    [],
  );

  /** Where the dragged song goes for a pointer at this height: the row under it, also after the list has scrolled. */
  const place = (clientY: number) => {
    const d = dragNow.current;
    const r = rects.current;
    if (!d || !r.length) return;
    const s = scroller.current;
    const y = s ? clientY - s.getBoundingClientRect().top + s.scrollTop : clientY;
    let at = r.findIndex((b) => y < b.bottom);
    if (at < 0) at = r.length - 1;
    at = Math.max(0, at);
    const order = idsNow.current.filter((i) => i !== d.id);
    order.splice(at, 0, d.id);
    if (order.some((v, i) => v !== d.order[i])) setDrag({ id: d.id, order });
  };
  /** One frame of edge scrolling: the closer the pointer is to an edge, the faster; the drop place follows. */
  const tick = (now: number) => {
    const dt = lastT.current ? Math.min(MAX_FRAME, Math.max(0, now - lastT.current)) : 16;
    lastT.current = now;
    frame.current = 0;
    const s = scroller.current;
    if (!s || !dragNow.current) return;
    const box = s.getBoundingClientRect();
    const zone = Math.min(EDGE, box.height / 3);
    const near = (d: number) => Math.min(1, Math.max(0, (zone - d) / zone));
    const speed = near(lastY.current - box.top) * -1 + near(box.bottom - lastY.current);
    if (speed) {
      s.scrollTop += Math.round(speed * EDGE_SPEED * dt) || Math.sign(speed);
      place(lastY.current);
    }
    frame.current = requestAnimationFrame(tick);
  };
  /** The pointer is followed on the window as well: a row that moves in the list can lose the pointer capture (WebKit does), and then the release would never reach the row. */
  const watching = useRef<(() => void) | null>(null);
  const latest = useRef({ onUp: () => {}, onMove: (_: PointerEvent) => {} });
  const endDrag = () => {
    stopScroll();
    watching.current?.();
    watching.current = null;
    dragNow.current = null;
    setDrag(null);
  };

  const onKey = (e: KeyboardEvent, id: number) => {
    const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!step) return;
    e.preventDefault();
    move(id, ids.indexOf(id) + step);
  };
  const onDown = (e: PointerEvent, id: number) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const s = scrollParent(ref.current);
    scroller.current = s;
    const base = s ? s.getBoundingClientRect().top - s.scrollTop : 0;
    rects.current = [...(ref.current?.children ?? [])].map((li) => {
      const r = li.getBoundingClientRect();
      return { top: r.top - base, bottom: r.bottom - base };
    });
    lastY.current = e.clientY;
    dragNow.current = { id, order: ids };
    setDrag({ id, order: ids });
    stopScroll();
    if (s) frame.current = requestAnimationFrame(tick);
    watching.current?.();
    const up = () => latest.current.onUp();
    const cancel = () => endDrag();
    const mv = (ev: globalThis.PointerEvent) => latest.current.onMove(ev as unknown as PointerEvent);
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    watching.current = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  };
  const onMove = (e: PointerEvent) => {
    if (!dragNow.current) return;
    lastY.current = e.clientY;
    place(e.clientY);
  };
  const onUp = () => {
    const d = dragNow.current;
    if (!d) return;
    const at = d.order.indexOf(d.id);
    endDrag();
    if (at !== ids.indexOf(d.id)) move(d.id, at);
  };
  latest.current = { onUp, onMove };

  if (rows.length === 0) return <p class="mu-none">ยังไม่มีเพลงต่อไป เพิ่มเพลงได้ด้านบน</p>;
  return (
    <ul class="mu-q" ref={ref}>
      {rows.map((t) => (
        <li key={t.id} class={drag?.id === t.id ? 'drag' : ''}>
          <button
            type="button"
            class="mu-grip"
            aria-label={`ย้ายเพลง ${t.title} (ลากได้ หรือกดลูกศรขึ้นลง)`}
            onPointerDown={(e) => onDown(e, t.id)}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={endDrag}
            onKeyDown={(e) => onKey(e, t.id)}
          >
            <MIcon name="grip" />
          </button>
          {/* the picture is a second, bigger handle for a finger; it is hidden from screen readers like the picture */}
          <span
            class="mu-handle"
            aria-hidden="true"
            onPointerDown={(e) => onDown(e, t.id)}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={endDrag}
          >
            <Thumb vid={t.vid} />
          </span>
          <span class="mu-tx">
            <b title={t.title}>{t.title}</b>
            <span>
              {t.name && <Dot uid={t.uid} name={t.name} />}
              {t.name ? `${t.name}${t.dur ? ' · ' : ''}` : ''}
              {t.dur ? musicClock(t.dur) : ''}
            </span>
          </span>
          <button
            type="button"
            class="mu-end"
            aria-label={`ให้ ${t.title} เป็นเพลงถัดไป`}
            title="ขึ้นบนสุด (เป็นเพลงถัดไป)"
            disabled={ids[0] === t.id}
            onClick={() => move(t.id, 0)}
          >
            <MIcon name="top" size={16} />
          </button>
          <button
            type="button"
            class="mu-end"
            aria-label={`ย้าย ${t.title} ไปท้ายคิว`}
            title="ไปท้ายสุด"
            disabled={ids[ids.length - 1] === t.id}
            onClick={() => move(t.id, ids.length - 1)}
          >
            <MIcon name="bottom" size={16} />
          </button>
          <button
            type="button"
            class="mu-x"
            aria-label={`เอา ${t.title} ออกจากคิว`}
            onClick={() => send(music, { t: 'music.rm', id: t.id })}
          >
            <Icon name="close" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The box where songs are added: a pasted link, or words to search for. */
function AddBox({ music, houseId, searchOn }: { music: MusicPlayer; houseId: string; searchOn: boolean | null }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<MusicVideo[] | null>(null);
  const [note, setNote] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // a suggested video clicked inside the player lands here as a link, ready to add
  const picked = music.picked.value;
  useEffect(() => {
    if (!picked) return;
    setText(`https://youtu.be/${picked}`);
    setFound(null);
    setNote('เลือกเพลงจากวิดีโอแล้ว กด “+ เพิ่มเข้าคิว” เพื่อฟังต่อ');
    music.picked.value = '';
    input.current?.focus();
  }, [picked]);
  useEffect(() => {
    if (!focusAddOnOpen) return;
    focusAddOnOpen = false;
    input.current?.focus();
  }, []);
  const queue = (v: MusicVideo) => {
    send(music, { t: 'music.add', vid: v.vid, title: v.title, channel: v.channel, ...(v.dur ? { dur: v.dur } : {}) });
    toast(`เพิ่มเข้าคิวแล้ว: ${v.title}`, 2200);
  };
  // a link to one video wins over the playlist it sits in; a link to a playlist alone adds the playlist
  const link = (q: string) => {
    const vid = parseYouTubeId(q);
    return { vid, list: vid ? null : parseYouTubePlaylistId(q) };
  };
  const queueList = (songs: MusicVideo[]) => {
    const room = MUSIC_MAX_QUEUE - (music.house.music.value?.st.queue.length ?? 0);
    for (let i = 0; i < songs.length; i += MUSIC_ADD_MANY_MAX)
      send(music, {
        t: 'music.addMany',
        songs: songs
          .slice(i, i + MUSIC_ADD_MANY_MAX)
          .map((v) => ({ vid: v.vid, title: v.title, channel: v.channel, ...(v.dur ? { dur: v.dur } : {}) })),
      });
    toast(
      songs.length > room
        ? `กำลังเพิ่มเพลงเท่าที่ว่างในคิว (สูงสุด ${MUSIC_MAX_QUEUE} เพลง)`
        : `กำลังเพิ่ม ${songs.length} เพลงเข้าคิว`,
      2800,
    );
  };
  const submit = async (e: Event) => {
    e.preventDefault();
    const q = text.trim();
    if (!q || busy) return;
    setNote('');
    const { vid, list } = link(q);
    if (!vid && !list && !searchOn) {
      setNote(searchOn === null ? 'รอสักครู่แล้วลองใหม่' : 'วางลิงก์ YouTube ให้ถูกต้อง (youtube.com หรือ youtu.be)');
      return;
    }
    setBusy(true);
    try {
      if (list) {
        const r = await api.musicPlaylist(houseId, list);
        if (r.videos.length === 0) setNote('ไม่มีเพลงที่เล่นได้ในเพลย์ลิสต์นี้');
        else {
          queueList(r.videos);
          setText('');
          setFound(null);
        }
      } else if (vid) {
        queue(await api.musicLookup(houseId, vid));
        setText('');
        setFound(null);
      } else setFound((await api.musicSearch(houseId, q)).results);
    } catch (err) {
      setNote(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <form class="mu-add" onSubmit={submit}>
        <input
          ref={input}
          type="text"
          value={text}
          maxLength={300}
          aria-label="วางลิงก์ YouTube หรือพิมพ์ค้นหา"
          placeholder={searchOn ? 'วางลิงก์ YouTube หรือพิมพ์ค้นหา…' : 'วางลิงก์ YouTube เพื่อเพิ่มเพลง'}
          onInput={(e) => setText((e.target as HTMLInputElement).value)}
        />
        <button type="submit" disabled={busy || !text.trim()}>
          {busy ? 'รอสักครู่…' : link(text).vid || link(text).list || !searchOn ? '+ เพิ่มเข้าคิว' : 'ค้นหา'}
        </button>
      </form>
      {note && (
        <p class="mu-note" role="status">
          {note}
        </p>
      )}
      {found &&
        (found.length === 0 ? (
          <p class="mu-note">ไม่พบเพลงที่ตรงกัน ลองคำอื่น หรือวางลิงก์ YouTube</p>
        ) : (
          <ul class="mu-res">
            {found.map((r) => (
              <li key={r.vid}>
                <Thumb vid={r.vid} />
                <span class="mu-tx">
                  <b title={r.title}>{r.title}</b>
                  <span>
                    {r.channel}
                    {r.dur ? ` · ${musicClock(r.dur)}` : ''}
                  </span>
                </span>
                <button type="button" class="mu-pl" onClick={() => queue(r)}>
                  + คิว
                </button>
              </li>
            ))}
          </ul>
        ))}
      {searchOn && <p class="mu-hint">วางลิงก์เพลงหรือเพลย์ลิสต์ YouTube ระบบจะหาชื่อเพลงให้</p>}
    </>
  );
}

export function MusicPanel({ music, houseId }: { music: MusicPlayer; houseId: string }) {
  const open = music.panelOpen.value;
  const cur = open ? music.now() : null;
  useVisibleTick(cur?.playing ? 1000 : null);
  const { seekTo, seekInput, seekChange } = useSeek(music);
  const [searchOn, setSearchOn] = useState<boolean | null>(null);
  // is search on in this house? asked once, when the panel is first opened
  useEffect(() => {
    if (!open || searchOn !== null) return;
    api
      .musicSearch(houseId, '')
      .then((r) => setSearchOn(r.on))
      .catch(() => setSearchOn(false));
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !(e.target instanceof HTMLInputElement && e.target.value))
        music.panelOpen.value = false;
    };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [open]);
  if (!open) return null;

  const mine = music.listening.value;
  const st = music.house.music.value?.st;
  const track = cur?.track;
  const listeners = music.house.musicWho.value;
  const roster = music.house.roster.value;
  const upcoming = st ? musicUpcoming(st) : [];
  const frac = track?.dur && cur ? Math.min(1, cur.pos / track.dur) : 0;
  const playing = st?.playing ?? false;
  const ctl = (msg: OutMsg) => () => send(music, msg);
  return (
    <section class="mu-panel" id="mu-panel" role="dialog" aria-label="เพลงในบ้าน">
      <header class="mu-ph">
        <b>เพลงในบ้าน</b>
        <span class="mu-lis">
          <span class="mu-dots">
            {listeners.slice(0, 4).map((uid) => {
              const name = uid === music.house.uid ? me.value?.name : roster.find((p) => p.uid === uid)?.name;
              return <Dot key={uid} uid={uid} name={name ?? ''} />;
            })}
          </span>
          ฟังอยู่ {listeners.length} คน
        </span>
        <button type="button" class="mu-close" aria-label="ปิดแผงเพลง" onClick={() => (music.panelOpen.value = false)}>
          <Icon name="close" />
        </button>
      </header>
      <div class="mu-slot" id="mu-slot">
        {track ? (
          <>
            <Thumb vid={track.vid} class="big" />
            <p>{mine ? 'กำลังเปิดวิดีโอ…' : 'กด “ฟังด้วย” เพื่อเปิดวิดีโอและเสียง'}</p>
          </>
        ) : (
          <p>ยังไม่มีเพลงในคิว เพิ่มเพลงด้านล่างได้เลย</p>
        )}
        {music.failed.value && mine && <p class="mu-note">เปิดตัวเล่น YouTube ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่</p>}
      </div>
      <div class="mu-now">
        <b>{track?.title ?? 'ยังไม่มีเพลง'}</b>
        {track && (
          <span>
            {track.channel}
            {track.name ? ` · เพิ่มโดย ${track.name}` : ''}
          </span>
        )}
      </div>
      <input
        type="range"
        class="mu-seek"
        aria-label="เลื่อนเวลาในเพลง (ทั้งบ้าน)"
        min={0}
        max={track?.dur ?? 1}
        step={1}
        disabled={!track?.dur}
        value={seekTo ?? Math.round(cur?.pos ?? 0)}
        style={{ '--fill': `${Math.round((seekTo !== null && track?.dur ? seekTo / track.dur : frac) * 100)}%` }}
        onInput={seekInput}
        onChange={seekChange}
      />
      <div class="mu-time">
        <span>{musicClock(seekTo ?? cur?.pos ?? 0)}</span>
        <span>{track?.dur ? musicClock(track.dur) : '--:--'}</span>
      </div>
      <p class="mu-lbl">ปุ่มแถวนี้ควบคุมเพลงของทั้งบ้าน</p>
      <div class="mu-ctls">
        <button
          type="button"
          class="mu-cb"
          aria-pressed={st?.shuffle ?? false}
          aria-label="สุ่มเพลง"
          onClick={ctl({ t: 'music.shuffle', on: !st?.shuffle })}
        >
          <MIcon name="shuffle" />
        </button>
        <button
          type="button"
          class="mu-cb"
          aria-label="เพลงก่อนหน้า"
          disabled={!track}
          onClick={() => send(music, { t: 'music.prev', ...seen(music) })}
        >
          <MIcon name="prev" />
        </button>
        <button
          type="button"
          class="mu-cb p"
          aria-label={playing ? 'หยุดเพลงทั้งบ้าน' : 'เล่นเพลงทั้งบ้าน'}
          disabled={!track}
          onClick={ctl({ t: 'music.play', on: !playing })}
        >
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <button
          type="button"
          class="mu-cb"
          aria-label="เพลงถัดไป"
          disabled={!track}
          onClick={() => send(music, { t: 'music.next', ...seen(music) })}
        >
          <MIcon name="next" />
        </button>
        <button
          type="button"
          class="mu-cb"
          aria-pressed={st?.repeat ?? false}
          aria-label="เล่นซ้ำคิว"
          onClick={ctl({ t: 'music.repeat', on: !st?.repeat })}
        >
          <MIcon name="repeat" />
        </button>
      </div>
      <div class="mu-mine">
        <label class="mu-vol">
          <Icon name="speaker" />
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(music.volume.value * 100)}
            aria-label="เสียงของฉัน"
            onInput={(e) => music.setVolume01(Number((e.target as HTMLInputElement).value) / 100)}
          />
          <span>เสียงของฉัน</span>
        </label>
        {track && (
          <button
            type="button"
            class={`mu-listen ${mine ? 'on' : ''}`}
            aria-pressed={mine}
            onClick={() => music.listen(!mine)}
          >
            <Icon name="head" />
            {mine ? 'ฟังอยู่ · กดเพื่อเลิกฟัง' : 'ฟังด้วย'}
          </button>
        )}
      </div>
      <AddBox music={music} houseId={houseId} searchOn={searchOn} />
      {searchOn && (
        <label class="mu-auto">
          <input
            type="checkbox"
            checked={!!st?.auto}
            onChange={(e) => send(music, { t: 'music.auto', on: (e.target as HTMLInputElement).checked })}
          />
          <span>เล่นเพลงคล้ายกันต่อเมื่อหมดคิว</span>
        </label>
      )}
      <div class="mu-qh">
        <span>ต่อไป · {upcoming.length} เพลง</span>
        <span>ลากเพื่อสลับลำดับ</span>
      </div>
      <div class="mu-qs">
        <Queue music={music} upcoming={upcoming} />
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------
// the one player: in the panel, or floating in a corner
// ---------------------------------------------------------------------------------------------------------

/** What the floating box measures: the video is 200 x 200 (YouTube's smallest), with a strip above and a bar below. */
const FLOAT_W = 200;
const STRIP_H = 30;
const BAR_H = 38;
const FLOAT_H = STRIP_H + FLOAT_W + BAR_H;
const MARGIN = 14;
/** Bottom corners stay above the map's tool bar. */
const DOCK = 84;
/** Top corners stay below the map's top bar. */
const TOP = 62;

/** The map area the box may sit in (the page outside the side panel). */
function area() {
  const w = document.querySelector('.world')?.getBoundingClientRect();
  return w && w.width > 0 ? w : { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
}
const cornerPos = (c: Corner) => {
  const b = area();
  return {
    x: c[1] === 'l' ? b.left + MARGIN : b.right - MARGIN - FLOAT_W,
    y: c[0] === 't' ? b.top + TOP : b.bottom - MARGIN - DOCK - FLOAT_H,
  };
};

export function MusicHost({ music }: { music: MusicPlayer }) {
  // the player only exists for someone who listens, and while there is a song
  if (!music.listening.value || music.house.music.value?.st.cur == null) return null;
  return <HostBox music={music} />;
}

function HostBox({ music }: { music: MusicPlayer }) {
  const docked = music.panelOpen.value;
  const corner = music.corner.value;
  const wrap = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x: number; y: number; dx: number; dy: number } | null>(null);
  const st = music.house.music.value?.st;
  const track = st?.queue.find((t) => t.id === st.cur);

  useEffect(() => {
    music.attach(vid.current);
    return () => music.attach(null);
  }, []);

  // put the box where it belongs: over the panel's picture area, or in its corner
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const place = () => {
      let x: number;
      let y: number;
      let w = FLOAT_W;
      let h = FLOAT_H;
      let clip = '';
      // the card's slot counts while the side panel shows it at full size (a folded phone sidebar does not)
      const slot = !docked && !drag ? document.getElementById('mu-card-slot') : null;
      const side = slot?.closest('.side')?.getBoundingClientRect();
      const card = slot?.getBoundingClientRect();
      const inCard =
        !docked && !drag && !!card && !!side && card.width >= FLOAT_W && side.left >= 0 && side.right <= innerWidth;
      el.classList.toggle('docked', docked);
      el.classList.toggle('incard', inCard);
      el.classList.toggle('float', !docked && !inCard);
      if (inCard && card && side) {
        ({ left: x, top: y, width: w, height: h } = card);
        clip = `inset(${Math.max(0, side.top - y)}px 0 ${Math.max(0, y + h - side.bottom)}px 0)`;
      } else if (docked) {
        const slot = document.getElementById('mu-slot')?.getBoundingClientRect();
        if (!slot) {
          el.style.visibility = 'hidden';
          return;
        }
        ({ left: x, top: y, width: w, height: h } = slot);
        // keep it inside the panel (on a very short window the panel scrolls)
        const p = document.getElementById('mu-panel')?.getBoundingClientRect();
        if (p)
          clip = `inset(${Math.max(0, p.top - y)}px ${Math.max(0, x + w - p.right)}px ${Math.max(0, y + h - p.bottom)}px ${Math.max(0, p.left - x)}px)`;
      } else if (drag) ({ x, y } = drag);
      else ({ x, y } = cornerPos(corner));
      const s = el.style;
      s.visibility = 'visible';
      s.left = `${Math.round(x)}px`;
      s.top = `${Math.round(y)}px`;
      s.width = `${Math.round(w)}px`;
      s.height = `${Math.round(h)}px`;
      s.clipPath = clip;
    };
    place();
    const stop = visibleInterval(place, 150, covered);
    addEventListener('resize', place);
    return () => {
      stop();
      removeEventListener('resize', place);
    };
  }, [docked, corner, drag]);

  const onDown = (e: PointerEvent) => {
    if (e.target !== e.currentTarget) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const r = wrap.current!.getBoundingClientRect();
    setDrag({ x: r.left, y: r.top, dx: e.clientX - r.left, dy: e.clientY - r.top });
  };
  const onMove = (e: PointerEvent) => {
    if (drag) setDrag({ ...drag, x: e.clientX - drag.dx, y: e.clientY - drag.dy });
  };
  const onUp = () => {
    if (!drag) return;
    // the nearest corner of the map takes it
    const b = area();
    const cx = drag.x + FLOAT_W / 2;
    const cy = drag.y + FLOAT_H / 2;
    music.setCorner(`${cy < (b.top + b.bottom) / 2 ? 't' : 'b'}${cx < (b.left + b.right) / 2 ? 'l' : 'r'}` as Corner);
    setDrag(null);
  };

  const playing = st?.playing ?? false;
  return (
    // docked / incard / float are set by place(), which knows where the box ended up
    <div
      ref={wrap}
      class={`mu-host${drag ? ' dragging' : ''}`}
      data-testid="music-host"
      data-covered={music.covered.value || covering.value > 0 ? '' : undefined}
    >
      <div
        class="mu-strip"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => setDrag(null)}
      >
        <button type="button" onClick={() => (music.panelOpen.value = true)}>
          ขยาย
        </button>
        <button type="button" onClick={() => music.listen(false)}>
          <Icon name="close" />
          เลิกฟัง
        </button>
      </div>
      <div class="mu-vid" ref={vid} />
      <div class="mu-fbar">
        <b title={track?.title}>{track?.title}</b>
        <button
          type="button"
          aria-label={playing ? 'หยุดเพลงทั้งบ้าน' : 'เล่นเพลงทั้งบ้านต่อ'}
          onClick={() => send(music, { t: 'music.play', on: !playing })}
        >
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <button type="button" aria-label="เพลงถัดไป" onClick={() => send(music, { t: 'music.next', ...seen(music) })}>
          <MIcon name="next" size={16} />
        </button>
      </div>
    </div>
  );
}
