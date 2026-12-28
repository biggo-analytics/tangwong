import { DEFAULT_LOOK, type LayeredLook, type Look } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { classicOf } from '../art/lz-traits';
import { api, errorText } from '../lib/api';
import { t } from '../lib/i18n';
import { lzOf, randomLz } from '../lib/look-lz';
import { me, toast } from '../lib/store';
import { LzEditor } from './LzEditor';

/**
 * Create or edit the guest profile: a display name and the layered character. A new person starts from a random
 * character; someone who never picked one starts from the character everyone already sees for them.
 */
export function ProfileForm({
  onDone,
  title,
  initialLook,
}: {
  onDone?: () => void;
  title: string;
  initialLook?: LayeredLook;
}) {
  const cur = me.value;
  const [name, setName] = useState(cur?.name ?? '');
  const [lz, setLz] = useState<LayeredLook>(() => initialLook ?? (cur ? lzOf(cur.look, cur.uid) : randomLz()));
  const [busy, setBusy] = useState(false);

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return toast(t('ใส่ชื่อที่เพื่อนเรียกก่อนนะ', 'Enter a nickname.'));
    setBusy(true);
    try {
      // older clients that are still open draw the classic figure: give them the nearest one to this character
      const classic = await classicOf(lz);
      // reading the pictures takes a moment: a sign-out or account switch meanwhile must not save under another account
      if (me.peek() !== cur) return;
      const look: Look = { ...DEFAULT_LOOK, ...classic, lz };
      const saved = await api.saveMe(name.trim(), look);
      // The editor can be dismissed while saving. A late response must not undo a sign-out or account switch.
      if (me.peek() !== cur) return;
      me.value = saved;
      onDone?.();
    } catch (err) {
      if (me.peek() === cur) toast(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="profile px" onSubmit={submit}>
      <h2>{title}</h2>
      <label class="field">
        {t('ชื่อที่เพื่อนเรียก', 'Nickname')}
        <input
          value={name}
          maxLength={24}
          autoComplete="nickname"
          placeholder={t('เช่น ต้น แพรว ลุงชาญ', 'For example, Ton or Praew')}
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
          required
        />
      </label>
      <LzEditor lz={lz} onChange={(patch) => setLz({ ...lz, ...patch })} onRandom={setLz} compact={!cur} />
      <p class="fine lz-credit">{t('ภาพตัวละคร: LimeZu (limezu.itch.io)', 'Characters by LimeZu (limezu.itch.io)')}</p>
      <button class="btn primary lg" type="submit" disabled={busy}>
        {cur ? t('บันทึก', 'Save') : t('เข้าบ้าน', 'Continue')}
      </button>
      {!cur && (
        <p class="fine">
          {t(
            'ไม่ต้องสมัคร ระบบใช้คุกกี้จำคุณในเบราว์เซอร์นี้ แต่งตัวภายหลังได้ที่เมนูชื่อของคุณ → โปรไฟล์ ชิปในเกมไม่มีมูลค่าเป็นเงิน',
            'No account needed. You can change your avatar later from your name menu → Profile. Game chips have no cash value.',
          )}
        </p>
      )}
    </form>
  );
}
