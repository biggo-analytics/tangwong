import type { Signal } from '@preact/signals';
import {
  alertsVolume,
  effectsVolume,
  friendsVolume,
  resetMixer,
  setAlertsVolume,
  setEffectsVolume,
  setFriendsVolume,
} from '../lib/mixer';
import type { MusicPlayer } from '../lib/music';
import { Modal } from './common';
import '../styles/volume-mixer.css';

interface Channel {
  id: string;
  label: string;
  hint: string;
  value: Signal<number>;
  set(v: number): void;
}

/** The volume of each kind of sound, for this browser only. The music's level is the same one as in the music panel. */
export function VolumeMixer({ music, onClose }: { music: MusicPlayer; onClose: () => void }) {
  const channels: Channel[] = [
    { id: 'friends', label: 'เสียงเพื่อน', hint: 'เสียงพูดของทุกคน', value: friendsVolume, set: setFriendsVolume },
    {
      id: 'music',
      label: 'เพลงในบ้าน',
      hint: 'ระดับเดียวกับแผงเพลง',
      value: music.volume,
      set: (v) => music.setVolume01(v),
    },
    { id: 'fx', label: 'เสียงเกมและเอฟเฟกต์', hint: 'ไพ่ ชิป ปาของ', value: effectsVolume, set: setEffectsVolume },
    { id: 'alert', label: 'เสียงแจ้งเตือน', hint: 'แชท เสียงเรียก เสียงกริ่ง', value: alertsVolume, set: setAlertsVolume },
  ];
  return (
    <Modal
      open
      onClose={onClose}
      icon="speaker"
      title="ปรับความดังเสียง"
      sub="บันทึกเฉพาะเบราว์เซอร์นี้ ไม่มีผลกับคนอื่นในบ้าน"
      size="sm"
    >
      <div class="vmix">
        {channels.map((c) => {
          const pct = Math.round(c.value.value * 100);
          return (
            <label key={c.id}>
              <span>
                {c.label}
                <small>{c.hint}</small>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={pct}
                aria-label={c.label}
                onInput={(e) => c.set(Number((e.target as HTMLInputElement).value) / 100)}
              />
              <output>{pct}%</output>
            </label>
          );
        })}
        <div>
          <button
            type="button"
            class="btn sm"
            onClick={() => {
              resetMixer();
              music.setVolume01(0.7);
            }}
          >
            คืนค่าเดิม
          </button>
          <button type="button" class="btn sm primary" data-initial-focus onClick={onClose}>
            เสร็จแล้ว
          </button>
        </div>
      </div>
    </Modal>
  );
}
