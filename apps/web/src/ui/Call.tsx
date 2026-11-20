import { useEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import type { LocalMedia } from '../lib/media';
import type { Mesh } from '../lib/rtc';
import { me } from '../lib/store';
import { ensurePerson } from '../world/people';
import { Icon, Portrait } from './common';

export function Video({
  stream,
  muted = true,
  class: cls,
}: {
  stream: MediaStream | null;
  muted?: boolean;
  class?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (v.srcObject !== stream) v.srcObject = stream;
    if (stream) void v.play().catch(() => undefined);
  }, [stream]);
  return <video ref={ref} class={cls} muted={muted} playsInline autoPlay />;
}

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
            <Video stream={stage ? (remote.get(stage.sid)?.screen ?? null) : media.screenStream.value} />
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

/** Screens shared by people you can hear show up as a floating picture you can enlarge. */
export function ScreenStage({ house, mesh, near }: { house: HouseSession; mesh: Mesh; near: number[] }) {
  const [big, setBig] = useState(false);
  const remote = mesh.remote.value;
  const sharer = house.roster.value.find((p) => p.share && near.includes(p.sid) && remote.get(p.sid)?.screen);
  if (!sharer) return null;
  return (
    <section class={`pip ${big ? 'big' : ''}`} aria-label={`จอของ ${sharer.name}`}>
      <header>
        <i class="rd" />
        <span>จอของ {sharer.name}</span>
        <button type="button" class="icon-btn" aria-label={big ? 'ย่อ' : 'ขยาย'} onClick={() => setBig(!big)}>
          <Icon name={big ? 'minimize' : 'plus'} />
        </button>
      </header>
      <Video stream={remote.get(sharer.sid)?.screen ?? null} />
    </section>
  );
}
