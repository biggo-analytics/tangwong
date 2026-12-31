import type { VisitMessage, VisitTarget } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { installedForTable } from '../games';
import { HouseSession, type OutMsg } from '../lib/house';
import { CAN_SHARE_SCREEN, LocalMedia } from '../lib/media';
import { Mesh } from '../lib/rtc';
import { me, navigate, toast } from '../lib/store';
import { clock } from '../lib/util';
import { Modal, Video } from './common';
import './visit.css';

type View = Extract<VisitMessage, { t: 'visit' }>;

/** Reuse the P2P and game clients without ever connecting to the main house socket. */
class VisitorRoom extends HouseSession {
  connection?: WebSocket;
  override send(msg: OutMsg) {
    if (msg.t === 'rtc' && this.connection?.readyState === WebSocket.OPEN)
      this.connection.send(JSON.stringify({ v: 1, ...msg }));
  }
}
interface Options {
  id: string;
  target?: VisitTarget;
  code?: string;
  onFold?: (folded: boolean) => void;
  onEnd?: () => void;
}
export function Visit({ id, target, code, onFold, onEnd }: Options) {
  const [view, setView] = useState<View | null>(null);
  const [room] = useState(() => new VisitorRoom(id, me.value!.uid));
  const [devices, setDevices] = useState<{ media: LocalMedia; mesh: Mesh } | null>(null);
  const [error, setError] = useState('');
  const [lines, setLines] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [folded, fold] = useState(false);
  const [playing, play] = useState(false);
  const chat = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const end = () => (onEnd ? onEnd() : navigate('/', true));
  const send = (data: object) => {
    if (room.connection?.readyState === WebSocket.OPEN) room.connection.send(JSON.stringify({ v: 1, ...data }));
  };
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ visit: code ?? 'new', ...target });
    const ws = new WebSocket(
      `${(location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host}/api/houses/${id}/visit?${query}`,
    );
    room.connection = ws;
    let mesh: Mesh | undefined;
    let media: LocalMedia | undefined;
    let endAt: ReturnType<typeof setTimeout> | undefined;
    let admitted = false;
    let iceReady = false;
    const pending: Extract<VisitMessage, { t: 'rtc' }>[] = [];

    let current: View | null = null;
    const sync = () => {
      if (!current || !mesh || !iceReady || !active) return;
      const others = new Set(current.people.filter((p) => !p.waiting && p.sid !== current?.sid).map((p) => p.sid));
      mesh.update(others, others);
    };
    const resume = () => mesh?.resumeAudio();
    window.addEventListener('pointerdown', resume);
    const retry = setInterval(sync, 3000);
    let lastReply = Date.now();
    const heartbeat = setInterval(() => {
      if (Date.now() - lastReply > 75000) return disconnected();
      if (ws.readyState === WebSocket.OPEN) ws.send('ping');
    }, 20000);
    const stop = () => {
      if (!active) return;
      active = false;
      clearTimeout(endAt);
      clearInterval(retry);
      clearInterval(heartbeat);
      window.removeEventListener('pointerdown', resume);
      room.connection = undefined;
      mesh?.closeAll();
      media?.stopAll();
      room.close();
      ws.close();
    };
    const disconnected = () => {
      if (!active) return;
      stop();
      play(false);
      fold(false);
      setError(admitted ? 'วงนี้สิ้นสุดแล้ว หรือขาดการเชื่อมต่อ' : 'เข้าวงไม่ได้ ลิงก์อาจหมดอายุ วงเต็ม หรือเจ้าภาพไม่ได้อนุมัติ');
    };
    ws.onclose = disconnected;
    ws.onmessage = ({ data }) => {
      if (!active || typeof data !== 'string') return;
      lastReply = Date.now();
      if (data === 'pong') return;
      const m = JSON.parse(data) as VisitMessage;
      if (m.t === 'error') return toast(m.text);
      if (m.t === 'text') return setLines((old) => [...old.slice(-49), `${m.name} · ${m.text}`]);
      if (m.t === 'rtc') {
        if (iceReady) return room.onRtc?.(m.from, m.data);
        if (admitted && pending.length < 96) pending.push(m);
        return;
      }
      if (m.t !== 'visit') return;
      current = m;
      room.sid.value = m.sid;
      setView(m);
      if (!endAt) endAt = setTimeout(disconnected, Math.max(0, m.until - (m.now ?? Date.now())));
      if (m.waiting) return;
      if (!admitted) {
        admitted = true;
        media = new LocalMedia();
        // The temporary room has its own explicit mic button and no house keyboard shortcuts.
        media.pushToTalk.value = false;
        mesh = new Mesh(room, media);
        setDevices({ media, mesh });
        const link = mesh;
        void fetch(`/api/houses/${id}/ice?visit=${m.code}`, { signal: AbortSignal.timeout(5000) })
          .then(async (res) => {
            if (res.ok) link.iceServers = (await res.json()).iceServers;
          })
          .catch(() => {})
          .finally(() => {
            if (!active) return;
            iceReady = true;
            sync();
            for (const frame of pending) room.onRtc?.(frame.from, frame.data);
            pending.length = 0;
          });
      }
      sync();
    };
    window.addEventListener('pagehide', disconnected);
    return () => {
      window.removeEventListener('pagehide', disconnected);
      stop();
    };
  }, [id, room, code, target]);
  useEffect(() => {
    if (lines.length && chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [lines]);
  const cam = devices?.media.cam.value ?? false,
    share = devices?.media.share.value ?? false;
  useEffect(() => {
    if (devices) send({ t: 'media', cam, share });
  }, [devices, cam, share]);
  const table = view && 'table' in view.target ? view.target.table : '';
  const game = table ? installedForTable(table) : null;
  const waiting = view?.people.filter((p) => p.waiting) ?? [];
  const url = `${location.origin}/h/${id}?visit=${view?.code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast('คัดลอกลิงก์แขกแล้ว');
    } catch {
      input.current?.select();
    }
  };
  if (!error && folded && view?.host)
    return (
      <button
        type="button"
        class="btn primary visit-float"
        onClick={() => {
          onFold?.(false);
          devices?.mesh.setDeafened(false);
          devices?.mesh.resumeAudio();
          fold(false);
        }}
      >
        วงแขก · รอ {waiting.length} คน
      </button>
    );
  if (!error && playing && game && devices) {
    const Game = game.screen.Table;
    return (
      <div class="visit-game">
        {view?.host && waiting.length > 0 && (
          <button type="button" class="btn visit-float" onClick={() => play(false)}>
            รออนุมัติ {waiting.length} คน
          </button>
        )}
        <Game
          houseId={id}
          house={room}
          table={table}
          summary={undefined}
          onChips={() => {}}
          onClose={() => play(false)}
          openRules={() => toast(game.module.name)}
          voice={{
            mic: devices.media.mic,
            toggleMic: () => void devices.media.setMic(!devices.media.mic.peek()),
            stateOf: () => 'idle',
          }}
        />
      </div>
    );
  }
  const media = devices?.media;
  const close = () => {
    if (error || !view?.host) return end();
    media?.stopBroadcast();
    devices?.mesh.setDeafened(true, true);
    onFold?.(true);
    fold(true);
  };
  return (
    <Modal
      open
      title={error ? 'สิ้นสุดการเชื่อมต่อ' : view?.waiting ? 'ห้องรออนุมัติ' : table ? `วงแขก · ${table}` : 'ห้องประชุมย่อยสำหรับแขก'}
      onClose={close}
    >
      <section class="visit-room">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button type="button" class="btn" onClick={end}>
              กลับ
            </button>
          </>
        ) : !view ? (
          <p role="status">กำลังติดต่อห้องรอ…</p>
        ) : view.waiting ? (
          <>
            <p role="status">ส่งคำขอแล้ว รอเจ้าภาพรับเข้าวง</p>
            <p>คุณยังไม่ได้เป็นสมาชิกบ้าน ระบบจะไม่เปิดไมค์หรือกล้องให้เอง</p>
            <button type="button" class="btn" onClick={end}>
              ยกเลิกคำขอ
            </button>
          </>
        ) : (
          <>
            <p>สิ้นสุดเวลา {clock(view.until)} น. หรือเมื่อเจ้าภาพปิดวง · รับได้ 8 คนรวมเจ้าภาพ</p>
            {view.host && (
              <>
                <p>
                  ส่งลิงก์นี้ให้แขกเท่านั้น{' '}
                  {table ? 'อนุมัติแล้วกดเข้าร่วมโต๊ะด้านล่างเพื่อเล่นกับแขก' : 'เสียง ภาพ และแชทจะแยกจากห้องหลัก ให้ผู้ร่วมวงใช้ลิงก์นี้ด้วยกัน'}{' '}
                  เปิดหน้านี้ค้างไว้เพื่อรับคนเข้าวง เมื่อย่อวงจะปิดไมค์ กล้อง และเสียงวงแขก แล้วกลับไปฟังเสียงบ้านตามเดิม
                </p>
                <div class="visit-tools">
                  <input
                    ref={input}
                    aria-label="ลิงก์แขกชั่วคราว"
                    value={url}
                    readOnly
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <button class="btn sm" type="button" onClick={copy}>
                    คัดลอกลิงก์แขก
                  </button>
                  <a
                    class="btn sm"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={`https://line.me/R/share?text=${encodeURIComponent(`รอเจ้าภาพอนุมัติเพื่อเข้าวงชั่วคราว ${url}`)}`}
                  >
                    แชร์ให้แขกผ่าน LINE
                  </a>
                </div>
                <strong>รออนุมัติ · {waiting.length} คน</strong>
              </>
            )}
            {view.people.map((p) => {
              const remote = devices?.mesh.remote.value.get(p.sid);
              const local = p.sid === view.sid;
              return (
                <div key={p.sid} class="visit-person">
                  <div class="visit-tools">
                    <b>
                      {p.name} {local ? '(คุณ)' : ''} {p.host ? '· เจ้าภาพ' : ''}
                    </b>
                    {view.host && !local && (
                      <>
                        {p.waiting && (
                          <button class="btn sm primary" type="button" onClick={() => send({ t: 'admit', to: p.sid })}>
                            อนุมัติ
                          </button>
                        )}
                        <button class="btn sm" type="button" onClick={() => send({ t: 'remove', to: p.sid })}>
                          {p.waiting ? 'ปฏิเสธ' : 'นำออก'}
                        </button>
                      </>
                    )}
                  </div>
                  {(local ? media?.camStream.value : p.cam && remote?.cam) && (
                    <Video stream={local ? (media?.camStream.value ?? null) : (remote?.cam ?? null)} />
                  )}
                  {(local ? media?.screenStream.value : p.share && remote?.screen) && (
                    <Video stream={local ? (media?.screenStream.value ?? null) : (remote?.screen ?? null)} />
                  )}
                </div>
              );
            })}
            {media && (
              <div class="visit-tools">
                <button class="btn sm" type="button" onClick={() => devices?.mesh.resumeAudio(true)}>
                  เปิดเสียงวง
                </button>
                <button
                  class="btn sm"
                  type="button"
                  aria-pressed={media.mic.value}
                  onClick={() => void media.setMic(!media.mic.peek())}
                >
                  {media.mic.value ? 'ปิดไมค์' : 'เปิดไมค์'}
                </button>
                <button
                  class="btn sm"
                  type="button"
                  aria-pressed={media.cam.value}
                  onClick={() => void media.setCam(!media.cam.peek())}
                >
                  {media.cam.value ? 'ปิดกล้อง' : 'เปิดกล้อง'}
                </button>
                {CAN_SHARE_SCREEN && (
                  <button class="btn sm" type="button" onClick={() => void media.setShare(!media.share.peek())}>
                    {media.share.value ? 'หยุดแชร์' : 'แชร์หน้าจอ'}
                  </button>
                )}
              </div>
            )}
            <div ref={chat} class="visit-log" role="log" aria-label="ข้อความเฉพาะวง">
              {lines.map((text, i) => (
                <div key={i}>{text}</div>
              ))}
            </div>
            <form
              class="visit-tools"
              onSubmit={(e) => {
                e.preventDefault();
                if (draft.trim()) {
                  send({ t: 'text', text: draft.trim() });
                  setDraft('');
                }
              }}
            >
              <input
                aria-label="ข้อความถึงวงแขก"
                placeholder="คุยในวงนี้ · ไม่เก็บประวัติ"
                maxLength={500}
                value={draft}
                onInput={(e) => setDraft(e.currentTarget.value)}
              />
              <button type="submit" class="btn sm" disabled={!draft.trim()}>
                ส่ง
              </button>
            </form>
            {game && (
              <>
                {!view.host && game.module.economy === 'chips' && <p>โต๊ะชิปเปิดให้แขกดูเกมเท่านั้น</p>}
                <button
                  class="btn primary"
                  type="button"
                  onClick={() => {
                    void media?.setCam(false);
                    void media?.setShare(false);
                    play(true);
                  }}
                >
                  เข้าร่วมโต๊ะ {table}
                </button>
              </>
            )}
            <div class="visit-tools">
              {view.host && (
                <button class="btn sm" type="button" onClick={close}>
                  ย่อและปิดไมค์กล้อง
                </button>
              )}
              <button class="btn sm stop" type="button" onClick={end}>
                {view.host ? 'ปิดวงและถอนสิทธิ์ทุกคน' : 'ออกจากวง'}
              </button>
            </div>
          </>
        )}
      </section>
    </Modal>
  );
}
