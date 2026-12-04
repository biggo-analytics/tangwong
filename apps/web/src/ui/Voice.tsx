import { useEffect, useState } from 'preact/hooks';
import type { LocalMedia } from '../lib/media';
import { storeSet } from '../lib/util';
import { fxIcon, fxName, VOICE_FX_OPTIONS, type VoiceFx } from '../lib/voicefx';
import { VOICE_RINGS, type World } from '../world/engine';
import { Toggle } from './common';

/** Where the voice settings box sits: by the side panel's link, or over a dock button (its left edge and tail, in px). */
export type VoiceAt = 'side' | { left: number; tail: number };

const POP_W = 300;
/** Room kept between the box and the map's edges. */
const EDGE = 8;

/** Place the box over `btn` (centred on it, kept inside the map), with its tail pointing at the button. */
export function voiceAnchor(btn: HTMLElement): VoiceAt {
  const map = btn.closest('.world');
  if (!map) return 'side';
  const m = map.getBoundingClientRect();
  const b = btn.getBoundingClientRect();
  const x = b.left + b.width / 2 - m.left;
  const left = Math.max(EDGE, Math.min(m.width - POP_W - EDGE, x - POP_W / 2));
  return { left, tail: Math.max(16, Math.min(POP_W - 16, x - left)) };
}

/** The small tag next to a name while that person speaks with a voice effect. */
export function FxBadge({ fx }: { fx: VoiceFx }) {
  return (
    <span class="fxbadge" title="กำลังใช้เสียงเปลี่ยน">
      {fxIcon(fx)} {fxName(fx)}
    </span>
  );
}

export function VoicePop({
  media,
  world,
  at,
  onClose,
}: {
  media: LocalMedia;
  world: World | null;
  at: VoiceAt;
  onClose: () => void;
}) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [radius, setRadius] = useState(world?.radius ?? 112);
  useEffect(() => {
    void media.devices().then(setDevices);
  }, [media.mic.value, media.cam.value]);
  const mics = devices.filter((d) => d.kind === 'audioinput');
  const cams = devices.filter((d) => d.kind === 'videoinput');
  return (
    <div
      class={`vpop px ${at === 'side' ? 'at-side' : 'at-dock'}`}
      style={at === 'side' ? undefined : { left: `${at.left}px` }}
      role="dialog"
      aria-label="ตั้งค่าเสียงและกล้อง"
    >
      {at !== 'side' && <i class="vpop-tail" style={{ left: `${at.tail}px` }} aria-hidden="true" />}
      <h4>
        เสียงและกล้อง
        <button type="button" class="btn sm" onClick={onClose}>
          ปิด
        </button>
      </h4>
      <label>
        ไมโครโฟน
        <select
          value={media.micDevice.value}
          onChange={(e) => void media.chooseMic((e.target as HTMLSelectElement).value)}
        >
          <option value="">ค่าเริ่มต้นของเครื่อง</option>
          {mics.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `ไมค์ ${i + 1}`}
            </option>
          ))}
        </select>
      </label>
      <label>
        กล้อง
        <select
          value={media.camDevice.value}
          onChange={(e) => void media.chooseCam((e.target as HTMLSelectElement).value)}
        >
          <option value="">ค่าเริ่มต้นของเครื่อง</option>
          {cams.map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `กล้อง ${i + 1}`}
            </option>
          ))}
        </select>
      </label>
      <div class="vrow">
        ระดับเสียงเข้า
        <span class="meter" aria-hidden="true">
          <i style={{ width: `${Math.round(media.level.value * 100)}%` }} />
        </span>
        <small>{media.mic.value ? 'ลองพูดดู แถบควรขยับ' : 'เปิดไมค์ก่อนถึงจะเห็นระดับเสียง'}</small>
      </div>
      <Toggle
        label="ตัดเสียงรบกวน"
        checked={media.noiseSuppression.value}
        onChange={(v) => void media.setNoiseSuppression(v)}
      />
      <Toggle label="กด Space ค้างเพื่อพูด" checked={media.pushToTalk.value} onChange={(v) => media.setPushToTalk(v)} />
      <fieldset class="ringset fxset">
        <legend class="rowlbl">เปลี่ยนเสียง</legend>
        <div class="fxopts">
          {VOICE_FX_OPTIONS.map((o) => (
            <button
              type="button"
              key={o.id || 'none'}
              class={media.fx.value === o.id ? 'on' : ''}
              aria-pressed={media.fx.value === o.id}
              onClick={() => media.setFx(o.id)}
            >
              <span aria-hidden="true">{o.icon}</span>
              {o.name}
            </button>
          ))}
        </div>
        <small>เพื่อนจะได้ยินเสียงแบบที่เลือก</small>
        <div class="fxtest">
          <button
            type="button"
            class={`btn sm${media.monitor.value ? ' on' : ''}`}
            aria-pressed={media.monitor.value}
            onClick={() => media.setMonitor(!media.monitor.value)}
          >
            {media.monitor.value ? '■ หยุดฟัง' : '▶ ลองฟังเสียงตัวเอง'}
          </button>
          <small>ใส่หูฟังก่อนจะได้ไม่หอน</small>
        </div>
      </fieldset>
      <fieldset class="ringset">
        <legend class="rowlbl">วงเสียงของคุณ</legend>
        <div class="ringopts">
          {VOICE_RINGS.map((r) => (
            <button
              type="button"
              key={r.px}
              class={radius === r.px ? 'on' : ''}
              aria-pressed={radius === r.px}
              onClick={() => {
                setRadius(r.px);
                storeSet('tw-ring', r.px);
                if (world) world.radius = r.px;
              }}
            >
              <i style={{ width: `${r.dot * 2}px`, height: `${r.dot * 2}px` }} />
              {r.name}
            </button>
          ))}
        </div>
        <small>ใช้กับพื้นที่โล่ง ถ้าอีกคนตั้งวงเล็กกว่า จะใช้วงของเขา</small>
      </fieldset>
    </div>
  );
}
