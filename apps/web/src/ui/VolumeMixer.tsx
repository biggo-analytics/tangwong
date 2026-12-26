import type { Signal } from '@preact/signals';
import * as A from '../art/art.js';
import {
  alertsVolume,
  effectsVolume,
  friendsVolume,
  gainToPercent,
  houseVolume,
  inviteVolume,
  percentToGain,
  resetMixer,
  ringVolume,
  setAlertsVolume,
  setEffectsVolume,
  setFriendsVolume,
  setHouseVolume,
  setInviteVolume,
  setRingVolume,
} from '../lib/mixer';
import type { MusicPlayer } from '../lib/music';
import { type PickRow, picks, type SoundId, setPick } from '../lib/sounds';
import { Modal } from './common';
import { SoundPicker } from './SoundPicker';
import '../styles/volume-mixer.css';

interface Channel {
  id: string;
  label: string;
  hint: string;
  value: Signal<number>;
  set(v: number): void;
  /** Gain 0 to 2 with a "ปกติ" mark in the middle, against a plain 0 to 1. */
  gain?: boolean;
  /** The row chooses its sound from the library (the sound engine's bus of the same name). */
  pick?: PickRow;
  /** What letting go of the slider plays, for a row that has no picker. */
  sample?: () => void;
}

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
      sample: () => A.SFX.card(),
    },
    {
      id: 'alert',
      label: 'แชทส่วนตัว',
      hint: 'ข้อความถึงเรา ถูกกล่าวถึง',
      value: alertsVolume,
      set: setAlertsVolume,
      pick: 'alert',
    },
    {
      id: 'house',
      label: 'แชทบ้าน',
      hint: 'ข้อความใหม่ในบ้าน',
      value: houseVolume,
      set: setHouseVolume,
      pick: 'house',
    },
    {
      id: 'ring',
      label: 'เสียงเรียกสาย',
      hint: 'โทรหา สะกิด กดกริ่ง',
      value: ringVolume,
      set: setRingVolume,
      pick: 'ring',
    },
    {
      id: 'invite',
      label: 'ชวนเล่นเกม',
      hint: 'เพื่อนชวนไปนั่งโต๊ะเกม',
      value: inviteVolume,
      set: setInviteVolume,
      pick: 'invite',
    },
  ];
  /** Hear a sound of the library on the row's own bus, at the row's current level. */
  const play = (row: PickRow, id: SoundId) => A.SFX.play(id, row);
  return (
    <Modal
      open
      onClose={onClose}
      icon="speaker"
      title="ปรับความดังเสียง"
      sub="ปรับเสียงในเบราว์เซอร์นี้เท่านั้น คนอื่นไม่ได้รับผล"
      size="sm"
    >
      <div class="vmix">
        {channels.map((c) => {
          const pct = c.gain ? gainToPercent(c.value.value) : Math.round(c.value.value * 100);
          const row = c.pick;
          return (
            <div class="vmix-row" key={c.id}>
              <label>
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
                    // letting go plays the row's sound at the new level (the engine reads the level at once)
                    onChange={() => (row ? play(row, picks[row].value) : c.sample?.())}
                  />
                  {c.gain && <i class="vmix-mid" aria-hidden="true" />}
                  {c.gain && <em class="vmix-midl">ปกติ</em>}
                </span>
                <output>{pct}%</output>
              </label>
              {row && (
                <SoundPicker
                  label={c.label}
                  value={picks[row].value}
                  onPick={(id) => setPick(row, id)}
                  onPlay={(id) => play(row, id)}
                />
              )}
            </div>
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
