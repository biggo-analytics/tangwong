import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import type { LocalMedia } from '../lib/media';
import type { Mesh } from '../lib/rtc';
import { me } from '../lib/store';
import { ensurePerson } from '../world/people';
import { Icon, Portrait, Video } from './common';
import { ShareView } from './ShareView';

export { Video };

/** The house call: everyone who pressed "คอลรวม" hears and sees each other, wherever they stand. */
export function CallOverlay(props: {
  house: HouseSession;
  media: LocalMedia;
  mesh: Mesh;
  onMin: () => void;
  onLeave: () => void;
}) {
  const { house, media, mesh } = props;
  const self = me.value!;
  const [t0] = useState(Date.now());
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const remote = mesh.remote.value;
  const inCall = house.roster.value.filter((p) => p.call);
  const shares = inCall.filter((p) => p.share && remote.get(p.sid)?.screen);
  const secs = Math.floor((Date.now() - t0) / 1000);
  const stage = shares[0];
  return (
    <section class="call" aria-label="คอลทั้งบ้าน">
      <header class="call-head">
        <span class="m-ico">
          <Icon name="phone" />
        </span>
        <div class="ttl">
          <b>คอลทั้งบ้าน</b>
          <span>
            {inCall.length + 1} คนในคอล · {String(Math.floor(secs / 60)).padStart(2, '0')}:
            {String(secs % 60).padStart(2, '0')}
          </span>
        </div>
        <span class="norec">ไม่มีการบันทึกเสียงหรือภาพ</span>
        <div class="tools">
          <button type="button" class="icon-btn" aria-label="ย่อคอล" onClick={props.onMin}>
            <Icon name="minimize" />
          </button>
        </div>
      </header>
      <div class="call-body">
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
            <span class="vnm">{!media.mic.value && <Icon name="micOff" />}คุณ</span>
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
      <footer class="call-bar">
        <button
          type="button"
          class={`cb ${media.mic.value ? '' : 'off'}`}
          onClick={() => void media.setMic(!media.mic.value)}
        >
          <Icon name={media.mic.value ? 'mic' : 'micOff'} />
          <small>ไมค์</small>
        </button>
        <button
          type="button"
          class={`cb ${media.cam.value ? '' : 'off'}`}
          onClick={() => void media.setCam(!media.cam.value)}
        >
          <Icon name={media.cam.value ? 'cam' : 'camOff'} />
          <small>กล้อง</small>
        </button>
        <button
          type="button"
          class={`cb ${media.share.value ? 'on' : ''}`}
          onClick={() => void media.setShare(!media.share.value)}
        >
          <Icon name="screen" />
          <small>{media.share.value ? 'หยุดแชร์' : 'แชร์จอ'}</small>
        </button>
        <button type="button" class="cb leave" onClick={props.onLeave}>
          <Icon name="phoneOff" />
          <small>ออกจากคอล</small>
        </button>
      </footer>
    </section>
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
  // the pen on the small picture opens it big (the picture to draw on should not be a thumbnail)
  const [drawing, setDrawing] = useState(false);
  // the big picture for drawing opens at about two thirds of the stage so the map stays in view; ใหญ่ widens it
  const [wide, setWide] = useState(false);
  const big = big0 || drawing;
  const remote = mesh.remote.value;
  const sharer = house.roster.value.find((p) => p.share && near.includes(p.sid) && remote.get(p.sid)?.screen);
  const own = !sharer && media.share.value && !coveredByOverlay && media.screenStream.value;
  useEffect(() => {
    if (!sharer && !own) setBig(false);
  }, [!sharer && !own]);
  if (!sharer && !own) return null;
  const title = sharer ? `จอของ ${sharer.name}` : 'จอของคุณ (กำลังแชร์)';
  return (
    <section class={`pip ${big ? 'big' : ''}${drawing ? ` drawing ${wide ? 'wide' : 'mid'}` : ''}`} aria-label={title}>
      <header>
        <i class="rd" />
        <span>{title}</span>
        {drawing && (
          <button type="button" class="btn xs pipsize" aria-pressed={wide} onClick={() => setWide(!wide)}>
            {wide ? 'เล็กลง' : 'ใหญ่'}
          </button>
        )}
        <button type="button" class="icon-btn" aria-label={big0 ? 'ย่อ' : 'ขยาย'} onClick={() => setBig(!big0)}>
          <Icon name={big0 ? 'minimize' : 'plus'} />
        </button>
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
    </section>
  );
}
