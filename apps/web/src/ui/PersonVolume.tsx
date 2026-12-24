import { personPercent, personRev, setPersonPercent } from '../lib/person-volume';
import { Icon } from './common';
import '../styles/person-volume.css';

/** How loud one friend is for me. 50% is how it always was, 100% is twice as loud. Only this browser keeps it. */
export function PersonVolume({ uid, name }: { uid: string; name: string }) {
  personRev.value;
  const pct = personPercent(uid);
  const label = `ความดังเสียงของ ${name}`;
  return (
    <div class="pvol">
      <label>
        <span class="pvol-head">
          <Icon name="speaker" />
          <span class="sr-only">{label}</span>
        </span>
        <span class="pvol-row">
          <span class="pvol-track">
            <input
              type="range"
              min={0}
              max={100}
              value={pct}
              aria-label={label}
              onInput={(e) => setPersonPercent(uid, Number((e.target as HTMLInputElement).value))}
            />
            <i class="pvol-mid" aria-hidden="true" />
          </span>
          <output>{pct}%</output>
        </span>
      </label>
      <small class="pvol-note">เฉพาะเครื่องนี้ คนอื่นไม่เห็น</small>
      {pct !== 50 && (
        <button type="button" class="btn sm" onClick={() => setPersonPercent(uid, 50)}>
          คืนค่า 50%
        </button>
      )}
    </div>
  );
}

/** A small "%" tag, only when the person is not at 50%. */
export function PersonVolumeTag({ uid }: { uid: string }) {
  personRev.value;
  const pct = personPercent(uid);
  return pct === 50 ? null : (
    <span class="pvol-tag" title="ความดังเสียงที่คุณตั้งไว้ให้คนนี้">
      {pct}%
    </span>
  );
}
