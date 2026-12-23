import type { Signal } from '@preact/signals';
import {
  alertsVolume,
  effectsVolume,
  friendsVolume,
  gainToPercent,
  percentToGain,
  resetMixer,
  ringVolume,
  setAlertsVolume,
  setEffectsVolume,
  setFriendsVolume,
  setRingVolume,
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
  /** Gain 0 to 2 with a "ปกติ" mark in the middle, against the music's plain 0 to 1. */
  gain?: boolean;
}

/** The volume of each kind of sound, for this browser only. The music's level is the same one as in the music panel. */
export function VolumeMixer({ music, onClose }: { music: MusicPlayer; onClose: () => void }) {
  const channels: Channel[] = [
    {
      id: 'friends',
      label: 'เสียงเพื่อน',
      hint: 'เสียงพูดของทุกคน',
      value: friendsVolume,
      set: setFriendsVolume,
      gain: true,
    },
    {
      id: 'music',
      label: 'เพลงในบ้าน',
      hint: 'ระดับเดียวกับแผงเพลง',
      value: music.volume,
      set: (v) => music.setVolume01(v),
    },
    {
      id: 'fx',
      label: 'เสียงเกมและเอฟเฟกต์',
      hint: 'ไพ่ ชิป ปาของ',
      value: effectsVolume,
      set: setEffectsVolume,
      gain: true,
    },
    {
      id: 'alert',
      label: 'แจ้งเตือนแชท',
      hint: 'ข้อความใหม่ ถูกกล่าวถึง',
      value: alertsVolume,
      set: setAlertsVolume,
      gain: true,
    },
    {
      id: 'ring',
      label: 'เสียงเรียกสาย',
      hint: 'มีคนโทรเรียก เสียงกริ่ง',
      value: ringVolume,
      set: setRingVolume,
      gain: true,
    },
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
          const pct = c.gain ? gainToPercent(c.value.value) : Math.round(c.value.value * 100);
          return (
            <label key={c.id}>
              <span>
                {c.label}
                <small>{c.hint}</small>
              </span>
              <span class="vmix-track">
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={pct}
                  aria-label={c.label}
                  onInput={(e) => {
                    const p = Number((e.target as HTMLInputElement).value);
                    c.set(c.gain ? percentToGain(p) : p / 100);
                  }}
                />
                {c.gain && <i class="vmix-mid" aria-hidden="true" />}
                {c.gain && <em class="vmix-midl">ปกติ</em>}
              </span>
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
