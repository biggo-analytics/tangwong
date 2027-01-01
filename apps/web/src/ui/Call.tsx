import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useCoversMusic } from '../lib/cover';
import type { HouseSession } from '../lib/house';
import { CAN_SHARE_SCREEN, type LocalMedia } from '../lib/media';
import type { Mesh } from '../lib/rtc';
import { me, toast } from '../lib/store';
import { useVisibleTick } from '../lib/visible-tick';
import { ensurePerson } from '../world/people';
import { CameraSwitch } from './CameraSwitch';
import { Icon, Portrait, Video } from './common';
import { useFullscreen } from './fullscreen';
import { ShareView } from './ShareLazy';
import { observeShareSize } from './share-size';

export { Video };

export function CallRoute({ mesh }: { mesh: Mesh }) {
  const mode = mesh.sfu.status.value;
  if (mode === 'off') return null;
  return (
    <span role="status">
      {' '}
      · {mode === 'active' ? 'คอลกลุ่มใหญ่ (SFU)' : mode === 'fallback' ? 'ต่อโดยตรงชั่วคราว' : 'กำลังต่อคอลกลุ่มใหญ่'}
    </span>
  );
}

/** How far the share picture lifts the camera box (its height plus a gap), so the two stack and never overlap. */
const shareLift = signal(0);
/** A click on someone's face on the map asks the camera box to show that person (`n` makes a repeat click count). */
export const camPick = signal<{ sid: number; n: number } | null>(null);

/** A separate hold control leaves the on/off switch available, even without a physical keyboard. */
export function CallVoice({ media, unmute }: { media: LocalMedia; unmute?: () => void }) {
  const held = useRef<number | null>(null);
  const push = media.mic.value && media.pushToTalk.value && !media.recovering.value;
  const release = () => {
    if (held.current === null) return;
    held.current = null;
    media.talk(false);
  };
  useEffect(() => release, [media, push]);
  if (!unmute && !push && !media.recovering.value) return null;
  return (
    <div class="call-voice">
      {unmute && (
        <button type="button" class="call-unmute" onClick={unmute}>
          <Icon name="speakerOff" />
          เปิดเสียงคนอื่น
        </button>
      )}
      {media.recovering.value && <span role="status">ไมค์หลุด กำลังต่อใหม่…</span>}
      {push && (
        <button
          type="button"
          aria-label="กดค้างเพื่อพูด"
          title="กดปุ่มนี้หรือ Space ค้างเพื่อพูด"
          aria-pressed={media.transmitting.value}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0 || held.current !== null) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            held.current = e.pointerId;
            media.talk(true);
          }}
          onPointerUp={release}
          onPointerCancel={release}
          onLostPointerCapture={release}
          onContextMenu={(e) => e.preventDefault()}
        >
          <Icon name={media.transmitting.value ? 'mic' : 'micOff'} />
          {media.transmitting.value ? 'กำลังส่งเสียง' : 'กดค้างเพื่อพูด'}
        </button>
      )}
    </div>
  );
}

/** The house call: everyone who pressed "คอลรวม" hears and sees each other, wherever they stand. */
export function CallOverlay(props: {
  house: HouseSession;
  media: LocalMedia;
  mesh: Mesh;
  unmute?: () => void;
  onMin: () => void;
  onLeave: () => void;
}) {
  const { house, media, mesh } = props;
  useCoversMusic();
  const self = me.value!;
  const [t0] = useState(Date.now());
  useVisibleTick(1000);
  const remote = mesh.remote.value;
  const inCall = house.roster.value.filter((p) => p.call);
  const shares = inCall.filter((p) => p.share && remote.get(p.sid)?.screen);
  const secs = Math.floor((Date.now() - t0) / 1000);
  const stage = shares[0];
  return (
    <section class="call house-call" aria-label="คอลทั้งบ้าน">
      <header class="call-head">
        <span class="m-ico">
          <Icon name="phone" />
        </span>
        <div class="ttl">
          <b>คอลทั้งบ้าน</b>
          <span>
            {inCall.length + 1} คนในคอล · {String(Math.floor(secs / 60)).padStart(2, '0')}:
            {String(secs % 60).padStart(2, '0')}
            <CallRoute mesh={mesh} />
          </span>
        </div>
        <span class="norec">ไม่มีการบันทึกเสียงหรือภาพ</span>
        <div class="tools">
          <button type="button" class="icon-btn" aria-label="ย่อคอล" onClick={props.onMin}>
            <Icon name="minimize" />
          </button>
        </div>
      </header>
      <div class={stage || media.share.value ? 'call-body presenting' : 'call-body'}>
        {(stage || media.share.value) && (
          <div class="stage">
            <span class="stag">
              <i class="rd" />
              {stage ? `จอของ ${stage.name}` : 'คุณกำลังแชร์จอ'}
            </span>
            <ShareView
              house={house}
              sharer={stage ? stage.sid : house.sid.value}
              mine={!stage}
              stream={stage ? (remote.get(stage.sid)?.screen ?? null) : media.screenStream.value}
              tools
            />
          </div>
        )}
        <div class="vgrid">
          <div class="vt">
            {media.cam.value ? (
              <Video stream={media.camStream.value} class="mirror" />
            ) : (
              <Portrait pid={ensurePerson(self.uid, self.name, self.look)} />
            )}
            <span class="vnm">{!media.transmitting.value && <Icon name="micOff" />}คุณ</span>
          </div>
          {inCall.map((p) => {
            const r = remote.get(p.sid);
            return (
              <div class="vt" key={p.sid}>
                {p.cam && r?.cam ? <Video stream={r.cam} /> : <Portrait pid={ensurePerson(p.uid, p.name, p.look)} />}
                <span class="vnm">
                  {!p.mic && <Icon name="micOff" />}
                  {p.name}
                  {r && !r.connected ? ' · กำลังต่อ…' : ''}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <CallVoice media={media} unmute={props.unmute} />
      <footer class="call-bar">
        <button
          type="button"
          aria-label="ไมค์"
          aria-pressed={media.mic.value}
          class={`cb ${media.mic.value ? '' : 'off'}`}
          onClick={() => void media.setMic(!media.mic.value)}
        >
          <Icon name={media.transmitting.value ? 'mic' : 'micOff'} />
          <small>{media.mic.value && media.pushToTalk.value ? 'กด Space ค้าง' : 'ไมค์'}</small>
        </button>
        <button
          type="button"
          aria-label="กล้อง"
          aria-pressed={media.cam.value}
          class={`cb ${media.cam.value ? '' : 'off'}`}
          onClick={() => void media.setCam(!media.cam.value)}
        >
          <Icon name={media.cam.value ? 'cam' : 'camOff'} />
          <small>กล้อง</small>
        </button>
        <CameraSwitch media={media} class="cb" label />
        {CAN_SHARE_SCREEN && (
          <button
            type="button"
            aria-label="แชร์จอ"
            aria-pressed={media.share.value}
            class={`cb ${media.share.value ? 'on' : ''}`}
            onClick={() => void media.setShare(!media.share.value)}
          >
            <Icon name="screen" />
            <small>{media.share.value ? 'หยุดแชร์' : 'แชร์จอ'}</small>
          </button>
        )}
        <button type="button" class="cb leave" aria-label="ออกจากคอล" onClick={props.onLeave}>
          <Icon name="phoneOff" />
          <small>ออกจากคอล</small>
        </button>
      </footer>
    </section>
  );
}

/**
 * The mic switch inside a full-screen or big share picture, so we can talk about the screen without leaving it.
 * It is the same switch as the call bar's (media.mic / setMic): white while on, red while off, with a hint when off.
 */
function ShareMic({ media }: { media: LocalMedia }) {
  const on = media.mic.value;
  const push = on && media.pushToTalk.value;
  return (
    <button
      type="button"
      class={`btn xs pipsize sharemic ${on ? '' : 'off'}`}
      aria-pressed={on}
      title={push ? 'กด Space ค้างเพื่อพูด กดปุ่มไมค์เพื่อปิด' : on ? 'ปิดไมค์' : 'เปิดไมค์'}
      onClick={() => void media.setMic(!on)}
    >
      <Icon name={on ? 'mic' : 'micOff'} />
      {on ? (push ? 'กด Space ค้าง' : 'ไมค์') : 'ปิดไมค์อยู่'}
    </button>
  );
}

/** A small reminder at the picture's bottom-left while the mic is off. */
function MicHint({ media }: { media: LocalMedia }) {
  if (media.mic.value) return null;
  return (
    <div class="mic-hint" role="status">
      ไมค์ปิดอยู่ คนอื่นไม่ได้ยินคุณ
    </div>
  );
}

/**
 * Screens shared by people you can hear show up as a floating picture you can enlarge. When we share from the dock
 * (and no full-screen call or meeting already shows our share) we get a floating preview of our own screen too, so
 * we see everyone's ink and can use the pen and the "let others draw" switch. The pen, colours and clear sit in a strip
 * under the picture, so they are in view at any size.
 */
export function ScreenStage({
  house,
  mesh,
  media,
  near,
  coveredByOverlay,
}: {
  house: HouseSession;
  mesh: Mesh;
  media: LocalMedia;
  near: number[];
  /** A full-screen call or meeting is open and already shows our own share. */
  coveredByOverlay: boolean;
}) {
  const [big0, setBig] = useState(false);
  // "พอดีเว็บ": the picture fills the stage and leaves the dock free; the browser's full screen stays separate
  const [fit, setFit] = useState(false);
  // the pen on the small picture opens it big (the picture to draw on should not be a thumbnail)
  const [drawing, setDrawing] = useState(false);
  // the big picture for drawing opens at about two thirds of the stage so the map stays in view; ใหญ่ widens it
  const [wide, setWide] = useState(false);
  const big = big0 || drawing;
  const fs = useFullscreen();
  const remote = mesh.remote.value;
  const sharer = house.roster.value.find((p) => p.share && near.includes(p.sid) && remote.get(p.sid)?.screen);
  const own = !sharer && media.share.value && !coveredByOverlay && media.screenStream.value;
  useEffect(() => {
    if (!sharer && !own) {
      setBig(false);
      setFit(false);
    }
  }, [!sharer && !own]);
  // the section's own height, while it sits in its small corner spot, decides where the camera box goes above it
  const shown = !!sharer || !!own;
  const lifted = shown && !big && !fit && !fs.full;
  useEffect(() => {
    const el = fs.ref.current;
    if (!lifted || !el) {
      shareLift.value = 0;
      return;
    }
    const measure = () => {
      shareLift.value = el.offsetHeight + 8;
    };
    measure();
    const stopObserving = observeShareSize(measure, el);
    return () => {
      stopObserving();
      shareLift.value = 0;
    };
  }, [lifted]);
  // the share ended: leave full screen (the section is gone, and a later share must not open full)
  useEffect(() => {
    if (!shown) fs.exit();
  }, [shown]);
  if (!sharer && !own) return null;
  const title = sharer ? `จอของ ${sharer.name}` : 'จอของคุณ (กำลังแชร์)';
  return (
    <section
      ref={fs.ref}
      class={`pip ${fs.full ? `fs${fs.fallback ? ' fs-fb' : ''}` : fit ? `fit${drawing ? ' drawing' : ''}` : `${big ? 'big' : ''}${drawing ? ` drawing ${wide ? 'wide' : 'mid'}` : ''}`}`}
      aria-label={title}
      onDblClick={(e) => {
        // double-click on the picture itself; with the pen on the target is the ink canvas, so drawing never toggles it
        if (sharer && (e.target as Element).tagName === 'VIDEO') fs.toggle();
      }}
    >
      <header>
        <i class="rd" />
        <span>{title}</span>
        {drawing && !fit && !fs.full && (
          <button type="button" class="btn xs pipsize" aria-pressed={wide} onClick={() => setWide(!wide)}>
            {wide ? 'เล็กลง' : 'ใหญ่'}
          </button>
        )}
        {(fs.full || big) && <ShareMic media={media} />}
        {fs.full ? (
          <button type="button" class="btn xs pipsize" onClick={fs.exit}>
            ออกจากเต็มจอ
          </button>
        ) : (
          <>
            {/* only for someone else's share: our own preview can draw over the whole page, outside this box */}
            {sharer && (
              <button type="button" class="icon-btn" aria-label="เต็มจอ" title="เต็มจอ" onClick={fs.toggle}>
                <Icon name="maximize" />
              </button>
            )}
            <button
              type="button"
              class="btn xs pipsize"
              aria-pressed={fit}
              title="ขยายเต็มหน้าโดยยังเห็นแถบควบคุม"
              onClick={() => setFit(!fit)}
            >
              พอดีเว็บ
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label={fit || big0 ? 'ย่อ' : 'ขยาย'}
              onClick={() => {
                setFit(false);
                setBig(!fit && !big0);
              }}
            >
              <Icon name={big0 ? 'minimize' : 'plus'} />
            </button>
          </>
        )}
      </header>
      <ShareView
        house={house}
        sharer={sharer ? sharer.sid : house.sid.value}
        mine={!sharer}
        stream={sharer ? (remote.get(sharer.sid)?.screen ?? null) : (own as MediaStream)}
        tools
        strip
        onDrawing={setDrawing}
      />
      {(fs.full || big) && <MicHint media={media} />}
    </section>
  );
}

/**
 * Cameras of people you can hear, as a floating box like the share picture: one person big, a row of small ones
 * to switch between when several have a camera, and full screen showing everybody in a grid. Our own camera is a tile
 * of the same size as the others in the full-screen grid and a thumbnail in the row (while others' cameras show). The picture only; the voice comes through the mesh's audio.
 */
export function CamStage({
  house,
  mesh,
  near,
  media,
}: {
  house: HouseSession;
  mesh: Mesh;
  near: number[];
  media: LocalMedia;
}) {
  const [big, setBig] = useState(false);
  const [fit, setFit] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const fs = useFullscreen();
  const remote = mesh.remote.value;
  const people = house.roster.value.filter(
    (p) => p.cam && p.sid !== house.sid.value && near.includes(p.sid) && remote.get(p.sid)?.cam,
  );
  const key = people.map((p) => p.sid).join(',');
  const known = useRef<number[]>([]);
  useEffect(() => {
    // somebody new turned a camera on: bring the box back if it was closed
    const sids = people.map((p) => p.sid);
    if (sids.some((sid) => !known.current.includes(sid))) setHidden(false);
    known.current = sids;
    if (!sids.length) {
      setBig(false);
      setFit(false);
      fs.exit();
    }
  }, [key]);
  // a click on that person's face on the map
  const pick = camPick.value;
  useEffect(() => {
    if (!pick) return;
    setSel(pick.sid);
    setHidden(false);
  }, [pick]);
  const mySid = house.sid.value;
  const mine = media.cam.value ? media.camStream.value : null;
  // the box holds whoever has a camera on: me (so I can see it works) and the people near me. It stays while one of them is left.
  const solo = !people.length && !!mine;
  if ((!people.length && !solo) || (hidden && !fs.full)) return null;
  const cur = people.find((p) => p.sid === sel) ?? people[0];
  const lift = shareLift.value;
  const viewMine = !!mine && (solo || sel === mySid);
  const title = fs.full
    ? `กล้อง ${people.length + (mine ? 1 : 0)} คน`
    : viewMine
      ? 'กล้องของคุณ'
      : `กล้องของ ${cur?.name ?? ''}`;
  const cols = Math.ceil(Math.sqrt(people.length + (mine ? 1 : 0)));
  return (
    <section
      ref={fs.ref}
      class={`pip camstage ${fs.full ? `fs${fs.fallback ? ' fs-fb' : ''}` : fit ? 'fit' : big ? 'big' : ''}${solo ? ' solo' : ''}`}
      style={{ '--lift': `${lift}px` }}
      aria-label={title}
    >
      <header>
        <i class="rd live" />
        <span>{title}</span>
        {solo && <small class="solo-note">เปิดอยู่</small>}
        {(fs.full || big) && <ShareMic media={media} />}
        {mine && <CameraSwitch media={media} class="icon-btn" down />}
        {fs.full ? (
          <button type="button" class="btn xs pipsize" onClick={fs.exit}>
            ออกจากเต็มจอ
          </button>
        ) : (
          <>
            <button type="button" class="icon-btn" aria-label="เต็มจอ" title="เต็มจอ" onClick={fs.toggle}>
              <Icon name="maximize" />
            </button>
            <button
              type="button"
              class="btn xs pipsize"
              aria-pressed={fit}
              title="ขยายเต็มหน้าโดยยังเห็นแถบควบคุม"
              onClick={() => setFit(!fit)}
            >
              พอดีเว็บ
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label={fit || big ? 'ย่อ' : 'ขยาย'}
              onClick={() => {
                setFit(false);
                setBig(!fit && !big);
              }}
            >
              <Icon name={big ? 'minimize' : 'plus'} />
            </button>
            <button
              type="button"
              class="icon-btn"
              aria-label="ซ่อนกล่องกล้อง"
              title="ซ่อนกล่องกล้อง"
              onClick={() => {
                setHidden(true);
                if (mine) toast('ซ่อนภาพบนจอคุณแล้ว กล้องของคุณยังเปิดอยู่');
              }}
            >
              <Icon name="close" />
            </button>
          </>
        )}
      </header>
      {fs.full ? (
        <div class="camgrid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {people.map((p) => (
            <figure key={p.sid}>
              <Video stream={remote.get(p.sid)?.cam ?? null} />
              <figcaption>{p.name}</figcaption>
            </figure>
          ))}
          {mine && (
            <figure class="camme">
              <Video stream={mine} class="mirror" />
              <figcaption>คุณ</figcaption>
            </figure>
          )}
        </div>
      ) : (
        <>
          <div class="cammain">
            {viewMine ? (
              <Video stream={mine} class="mirror" />
            ) : (
              <Video stream={remote.get(cur?.sid ?? 0)?.cam ?? null} />
            )}
          </div>
          {!solo && (people.length > 1 || mine) && (
            <div class="camthumbs">
              {people.map((p) => (
                <button
                  type="button"
                  key={p.sid}
                  class={p.sid === cur?.sid && !viewMine ? 'on' : ''}
                  aria-pressed={p.sid === cur?.sid && !viewMine}
                  aria-label={`ดูกล้องของ ${p.name}`}
                  onClick={() => setSel(p.sid)}
                >
                  <Video stream={remote.get(p.sid)?.cam ?? null} />
                  <small>{p.name}</small>
                </button>
              ))}
              {mine && (
                <button
                  type="button"
                  class={viewMine ? 'on' : ''}
                  aria-pressed={viewMine}
                  aria-label="ดูกล้องของคุณ"
                  onClick={() => setSel(mySid)}
                >
                  <Video stream={mine} class="mirror" />
                  <small>คุณ</small>
                </button>
              )}
            </div>
          )}
        </>
      )}
      {(fs.full || big) && <MicHint media={media} />}
    </section>
  );
}
