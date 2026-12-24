import type { LayeredLook, Look } from '@tangwong/protocol';
import { DEFAULT_LOOK } from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import { classicOf } from '../art/lz-traits';
import { drawFrame, lzImages } from '../art/lzdraw';
import { api, errorText } from '../lib/api';
import { t } from '../lib/i18n';
import { seededLz } from '../lib/look-lz';
import { me, toast } from '../lib/store';
import { ProfileForm } from './Profile';
import '../styles/game-invite.css';

const SEEN = 'tw-lz-seen';
const seen = () => {
  try {
    return localStorage.getItem(SEEN) === '1';
  } catch {
    return false;
  }
};
const markSeen = () => {
  try {
    localStorage.setItem(SEEN, '1');
  } catch {
    // private mode: the dialog may come again, which does no harm
  }
};

/** Does this person still wear the classic figure, and has the dialog not been dealt with in this browser? */
export const needsNewLook = (look: Look | undefined | null) => !!look && !look.lz && !seen();

/** The character facing the viewer, 4x. */
function Face({ lz }: { lz: LayeredLook }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(lz);
  useEffect(() => {
    let on = true;
    void lzImages(lz).then((ims) => {
      const g = ref.current?.getContext('2d');
      if (!on || !g) return;
      g.clearRect(0, 0, 64, 104);
      g.imageSmoothingEnabled = false;
      g.save();
      g.scale(4, 4);
      // the frame is 32 rows tall but the figure only fills rows 7 to 31
      drawFrame(g, ims, 3, 0, 0, -6);
      g.restore();
    });
    return () => {
      on = false;
    };
  }, [key]);
  return (
    <canvas
      ref={ref}
      class="newlook-face"
      width={64}
      height={104}
      role="img"
      aria-label={t('ตัวละครใหม่', 'New character')}
    />
  );
}

/**
 * A one-time dialog for people who still wear the classic figure: everyone else already sees the character drawn from
 * their id, so that is the one shown. Closing it keeps that character; "ใช้ตัวนี้" saves it, "สุ่มใหม่" tries another,
 * "แต่งเอง" opens the editor.
 */
export function NewLook() {
  const user = me.value;
  const [open, setOpen] = useState(() => needsNewLook(user?.look));
  const [salt, setSalt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) dialog.current?.focus({ preventScroll: true });
  }, [open, editing]);
  if (!open || !user || user.look.lz) return null;
  const lz = seededLz(user.uid, salt);
  const close = () => {
    markSeen();
    setOpen(false);
  };
  const use = async () => {
    setBusy(true);
    try {
      const classic = await classicOf(lz);
      if (me.peek() !== user) return;
      const look: Look = { ...DEFAULT_LOOK, ...classic, lz };
      const saved = await api.saveMe(user.name, look);
      if (me.peek() !== user) return;
      me.value = saved;
      close();
    } catch (err) {
      if (me.peek() === user) toast(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: backdrop is not a control
    <div
      class="modal-wrap gi-wrap"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') close();
      }}
    >
      <div
        ref={dialog}
        tabIndex={-1}
        class="gi-card newlook"
        role="dialog"
        aria-modal="true"
        aria-label={t('ตัวละครแบบใหม่ของคุณ', 'Your new character')}
      >
        {editing ? (
          <ProfileForm
            initialLook={lz}
            title={t('ชื่อและหน้าตา', 'Name and appearance')}
            onDone={() => {
              markSeen();
              setOpen(false);
            }}
          />
        ) : (
          <>
            <h2>{t('ตัวละครแบบใหม่ของคุณ', 'Your new character')}</h2>
            <p class="fine">
              {t(
                'ตัวละครแบบเดิมเลิกใช้แล้ว เพื่อน ๆ เห็นคุณเป็นตัวนี้ ปิดหน้าต่างนี้ถ้าชอบอยู่แล้ว',
                'The classic figure is retired. This is how your friends see you now. Close this if you like it.',
              )}
            </p>
            <Face lz={lz} />
            <div class="newlook-acts">
              <button type="button" class="btn primary" disabled={busy} onClick={() => void use()}>
                {t('ใช้ตัวนี้', 'Use this one')}
              </button>
              <button type="button" class="btn" disabled={busy} onClick={() => setSalt(salt + 1)}>
                {t('สุ่มใหม่', 'Try another')}
              </button>
              <button type="button" class="btn ghost" disabled={busy} onClick={() => setEditing(true)}>
                {t('แต่งเอง', 'Customize')}
              </button>
            </div>
          </>
        )}
        <button type="button" class="btn ghost" disabled={busy} onClick={close}>
          {t('ปิด', 'Close')}
        </button>
      </div>
    </div>
  );
}
