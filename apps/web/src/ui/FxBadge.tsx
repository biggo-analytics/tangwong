import { fxIcon, fxName, type VoiceFx } from '../lib/voicefx';

/** The small tag next to a name while that person speaks with a voice effect. */
export function FxBadge({ fx }: { fx: VoiceFx }) {
  return (
    <span class="fxbadge" title="กำลังใช้เสียงเปลี่ยน">
      {fxIcon(fx)} {fxName(fx)}
    </span>
  );
}
