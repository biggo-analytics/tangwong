import { useEffect, useState } from 'preact/hooks';
import type { LocalMedia } from '../lib/media';
import { storeSet } from '../lib/util';
import { VOICE_RINGS, type World } from '../world/engine';
import { Toggle } from './common';

export function VoicePop({ media, world, onClose }: { media: LocalMedia; world: World | null; onClose: () => void }) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [radius, setRadius] = useState(world?.radius ?? 112);
  useEffect(() => {
    void media.devices().then(setDevices);
  }, [media.mic.value, media.cam.value]);
  const mics = devices.filter((d) => d.kind === 'audioinput');
  const cams = devices.filter((d) => d.kind === 'videoinput');
  return (
    <div class="vpop px" role="dialog" aria-label="ตั้งค่าเสียงและกล้อง">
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
