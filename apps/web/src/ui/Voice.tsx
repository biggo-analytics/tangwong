import { useEffect, useState } from 'preact/hooks';
import type { LocalMedia } from '../lib/media';
import type { NoiseLevel } from '../lib/noise-level';
import { storeSet } from '../lib/util';
import { VOICE_FX_OPTIONS } from '../lib/voicefx';
import { VOICE_RINGS, type World } from '../world/engine';
import '../styles/voice-settings.css';
import { Icon } from './common';

const NOISE_OPTIONS: [NoiseLevel, string][] = [
  ['off', 'ปิด'],
  ['normal', 'ปกติ'],
  ['strong', 'แรง'],
];

/** A settings row with a round icon, a name, a one-line hint and the switch on the right. */
function SwitchRow(props: {
  id: string;
  icon: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label class="vrw">
      <span class="vic">
        <Icon name={props.icon} />
      </span>
      <span class="t">
        <b id={props.id}>{props.label}</b>
        <small id={`${props.id}-h`}>{props.hint}</small>
      </span>
      <input
        type="checkbox"
        class="tg"
        aria-labelledby={props.id}
        aria-describedby={`${props.id}-h`}
        checked={props.checked}
        onChange={(e) => props.onChange((e.target as HTMLInputElement).checked)}
      />
    </label>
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
  // the name shown under a device row: the picked device, or the default while none is picked
  const picked = (list: MediaDeviceInfo[], id: string, fallback: string) => {
    const at = list.findIndex((d) => d.deviceId === id);
    return at < 0 ? 'ค่าเริ่มต้นของเครื่อง' : list[at]?.label || `${fallback} ${at + 1}`;
  };
  const noise = media.noiseLevel.value;
  return (
    <div
      class={`vpop px vs ${anchor ? 'at-dock' : 'at-side'}`}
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
      <h6>อุปกรณ์</h6>
      <div class="vgrp">
        <label class="vrw vsel">
          <span class="vic">
            <Icon name="mic" />
          </span>
          <span class="t">
            <b>ไมโครโฟน</b>
            <small>{picked(mics, media.micDevice.value, 'ไมค์')}</small>
            <small class="vlv">ระดับเสียงเข้า</small>
            <span class="meter" aria-hidden="true">
              <i style={{ width: `${Math.round(media.level.value * 100)}%` }} />
            </span>
            <small>{media.mic.value ? 'ลองพูดแล้วดูว่าแถบขยับไหม' : 'เปิดไมค์เพื่อดูระดับเสียง'}</small>
          </span>
          <span class="vv" aria-hidden="true">
            เปลี่ยน ›
          </span>
          <select
            aria-label="ไมโครโฟน"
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
        <label class="vrw vsel">
          <span class="vic">
            <Icon name="cam" />
          </span>
          <span class="t">
            <b>กล้อง</b>
            <small>{picked(cams, media.camDevice.value, 'กล้อง')}</small>
          </span>
          <span class="vv" aria-hidden="true">
            เปลี่ยน ›
          </span>
          <select
            aria-label="กล้อง"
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
        {openPrivacy && (
          <button type="button" class="vrw vbtn" onClick={openPrivacy}>
            <span class="vic warn">
              <Icon name="bell" />
            </span>
            <span class="t">
              <b>ป้องกันลืมปิดไมค์และกล้อง</b>
              <small>เตือนเมื่อเปิดไมค์ กล้อง หรือแชร์จอค้างไว้</small>
            </span>
            <span class="vv" aria-hidden="true">
              ตั้งค่า ›
            </span>
          </button>
        )}
      </div>
      <h6>เสียงรอบตัว</h6>
      <div class="vgrp">
        <fieldset class="vseg nsset">
          <legend>ตัดเสียงรบกวน</legend>
          <div class="vsegs">
            {NOISE_OPTIONS.map(([id, name]) => (
              <button
                type="button"
                key={id}
                aria-label={id === 'off' ? 'ปิดการตัดเสียงรบกวน' : undefined}
                class={noise === id ? 'on' : ''}
                aria-pressed={noise === id}
                onClick={() => void media.setNoiseLevel(id)}
              >
                {name}
              </button>
            ))}
          </div>
          <small>
            {noise === 'strong'
              ? 'ลดเสียงพัดลม แอร์ คีย์บอร์ด และเสียงรถ ใช้ซีพียูเพิ่มเพื่อกรองเสียงในเครื่อง'
              : noise === 'normal'
                ? 'ใช้ตัวกรองของเบราว์เซอร์ ถ้ายังมีเสียงรบกวน ลองเลือก “แรง”'
                : 'ส่งเสียงจากไมค์โดยไม่ตัดเสียงรบกวน'}
          </small>
        </fieldset>
        <SwitchRow
          id="vp-ptt"
          icon="mic"
          label="กด Space ค้างเพื่อพูด"
          hint="ปล่อยปุ่มเพื่อปิดเสียง"
          checked={media.pushToTalk.value}
          onChange={(v) => media.setPushToTalk(v)}
        />
      </div>
      <h6>เสียงของฉัน</h6>
      <fieldset class="vgrp vfx fxset">
        <legend>เปลี่ยนเสียง</legend>
        <div class="vfxs">
          {VOICE_FX_OPTIONS.map((o) => (
            <button
              type="button"
              key={o.id || 'none'}
              class={media.fx.value === o.id ? 'on' : ''}
              aria-pressed={media.fx.value === o.id}
              onClick={() => media.setFx(o.id)}
            >
              <Icon name={o.line} />
              {o.name}
            </button>
          ))}
        </div>
        <small>เพื่อนจะได้ยินเสียงแบบที่เลือก</small>
        <div class="vtest">
          <button
            type="button"
            class={`btn sm${media.monitor.value ? ' on' : ''}`}
            aria-pressed={media.monitor.value}
            onClick={() => media.setMonitor(!media.monitor.value)}
          >
            {media.monitor.value ? '■ หยุดฟัง' : '▶ ลองฟังเสียงตัวเอง'}
          </button>
          <small>ใส่หูฟังเพื่อป้องกันเสียงหอน</small>
        </div>
      </fieldset>
      <fieldset class="vring">
        <legend>วงเสียงของคุณ</legend>
        <div class="vgrp">
          <div class="vrings">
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
          <small>ในพื้นที่โล่ง ระยะที่ได้ยินกันขึ้นอยู่กับวงที่เล็กกว่า</small>
        </div>
      </fieldset>
      <h6>ประหยัด</h6>
      <div class="vgrp">
        {world && (
          <SwitchRow
            id="vp-power"
            icon="leaf"
            label="ประหยัดแบตเตอรี่แผนที่"
            hint="ลดความถี่ในการวาดแผนที่ โดยเฉพาะตอนอยู่นิ่ง"
            checked={world.powerSave.value}
            onChange={(v) => world.setPowerSave(v)}
          />
        )}
        <SwitchRow
          id="vp-data"
          icon="cam"
          label="ประหยัดเน็ตกล้องและแชร์จอ"
          hint="ลดความละเอียดกล้องและลดเฟรมเรตของกล้องกับจอที่แชร์"
          checked={media.saveData.value}
          onChange={(v) => media.setSaveData(v)}
        />
      </div>
    </div>
  );
}
