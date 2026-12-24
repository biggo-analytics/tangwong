import { useEffect, useState } from 'preact/hooks';
import type { LocalMedia } from '../lib/media';
import type { NoiseLevel } from '../lib/noise-level';
import { storeSet } from '../lib/util';
import { fxIcon, fxName, VOICE_FX_OPTIONS, type VoiceFx } from '../lib/voicefx';
import { VOICE_RINGS, type World } from '../world/engine';
import { Toggle } from './common';

const NOISE_OPTIONS: [NoiseLevel, string][] = [
  ['off', 'ปิด'],
  ['normal', 'ปกติ'],
  ['strong', 'แรง'],
];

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
  anchor,
  openPrivacy,
  onClose,
}: {
  media: LocalMedia;
  world: World | null;
  anchor: string | null;
  openPrivacy?: () => void;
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
      class={`vpop px ${anchor ? 'at-dock' : 'at-side'}`}
      style={{ '--anchor': anchor ?? '0%' }}
      role="dialog"
      aria-label="ตั้งค่าเสียงและกล้อง"
    >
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
      {openPrivacy && (
        <button type="button" class="btn sm" onClick={openPrivacy}>
          ป้องกันลืมปิดไมค์และกล้อง
        </button>
      )}
      <fieldset class="ringset fxset nsset">
        <legend class="rowlbl">ตัดเสียงรบกวน</legend>
        <div class="fxopts">
          {NOISE_OPTIONS.map(([id, name]) => (
            <button
              type="button"
              key={id}
              aria-label={id === 'off' ? 'ปิดการตัดเสียงรบกวน' : undefined}
              class={media.noiseLevel.value === id ? 'on' : ''}
              aria-pressed={media.noiseLevel.value === id}
              onClick={() => void media.setNoiseLevel(id)}
            >
              {name}
            </button>
          ))}
        </div>
        <small>
          {media.noiseLevel.value === 'strong'
            ? 'แรง ช่วยลดเสียงรบกวนรอบตัว เช่น เสียงพัดลม แอร์ คีย์บอร์ด และเสียงรถ โดยประมวลผลบนเครื่องของคุณ ใช้ซีพียูเพิ่มขึ้น'
            : media.noiseLevel.value === 'normal'
              ? 'ปกติ ใช้ตัวตัดเสียงของเบราว์เซอร์ ถ้ายังได้ยินเสียงรบกวนลองเลือก แรง'
              : 'ปิด ส่งเสียงไมค์ตามจริง'}
        </small>
      </fieldset>
      <Toggle label="กด Space ค้างเพื่อพูด" checked={media.pushToTalk.value} onChange={(v) => media.setPushToTalk(v)} />
      {world && (
        <Toggle label="ประหยัดแบตเตอรี่แผนที่" checked={world.powerSave.value} onChange={(v) => world.setPowerSave(v)} />
      )}
      <Toggle label="ประหยัดเน็ตกล้องและแชร์จอ" checked={media.saveData.value} onChange={(v) => media.setSaveData(v)} />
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
                if (world) {
                  world.radius = r.px;
                  world.pushState();
                }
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
