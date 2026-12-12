import { HouseNameSchema } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import * as v from 'valibot';
import { api, errorText } from '../lib/api';
import { appDescription, t } from '../lib/i18n';
import { finishSignOut } from '../lib/sign-out';
import { knownHouses, me, navigate, rememberHouse, toast } from '../lib/store';
import { Support } from '../modules/support';
import { Modal } from './common';
import { DisplayOptions } from './DisplayOptions';
import { PrivacyLink } from './Privacy';
import { ProfileForm } from './Profile';
import { AccountCard } from './SignIn';

/** Landing page after sign-in: your houses, create a house, open an invite link. */
export function Home() {
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const create = async (e: Event) => {
    e.preventDefault();
    const parsed = v.safeParse(HouseNameSchema, name);
    if (!parsed.success)
      return toast(t(parsed.issues[0]?.message ?? 'ชื่อบ้านใช้ไม่ได้', 'Enter a house name of up to 40 characters.'));
    setBusy(true);
    try {
      const user = me.peek();
      const h = await api.createHouse(parsed.output);
      if (me.peek()?.uid !== user?.uid) return;
      rememberHouse({ id: h.id, name: h.name, role: h.role, at: Date.now() });
      navigate(`/h/${h.id}`);
    } catch (err) {
      toast(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const open = (e: Event) => {
    e.preventDefault();
    try {
      const u = new URL(link.trim(), location.origin);
      const m = /^\/h\/([a-z0-9]{10})\/?$/.exec(u.pathname);
      if (!m) throw new Error();
      navigate(`${u.pathname}${u.search}`);
    } catch {
      toast(t('ลิงก์ชวนไม่ถูกต้อง ลองคัดลอกมาใหม่ทั้งลิงก์', 'Paste the full invitation link and try again.'));
    }
  };

  const logout = async () => {
    try {
      await api.logout();
      finishSignOut();
    } catch {
      toast(
        t('ออกจากระบบไม่สำเร็จ ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง', 'Sign-out failed. Check your connection and try again.'),
      );
    }
  };

  return (
    <main class="home">
      <header class="home-head">
        <div class="brand">
          <img src="/icons/icon-192.png" alt="" width={44} height={44} />
          <div>
            <h1>{t('ตั้งวง', 'TangWong')}</h1>
            <p>{appDescription()}</p>
          </div>
        </div>
        <div class="home-tools">
          <DisplayOptions />
          <button type="button" class="btn sm" onClick={() => setEditing(true)}>
            {me.value?.name} · {t('แก้โปรไฟล์', 'Edit profile')}
          </button>
          <button type="button" class="btn sm" onClick={() => void logout()}>
            {t('ออกจากระบบ', 'Sign out')}
          </button>
        </div>
      </header>

      <section class="home-grid">
        <AccountCard />
        <div class="px home-card">
          <h2>{t('บ้านของฉัน', 'My houses')}</h2>
          {knownHouses.value.length ? (
            <ul class="house-list">
              {knownHouses.value.map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => navigate(`/h/${h.id}`)}>
                    <b>{h.name}</b>
                    <span>{h.role === 'owner' ? t('เจ้าของบ้าน', 'Owner') : t('สมาชิก', 'Member')}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p class="muted">
              {t(
                'ยังไม่มีบ้าน สร้างบ้านให้ก๊วน หรือเปิดลิงก์ชวนจากเพื่อน',
                'Create your first house or open an invitation from a friend.',
              )}
            </p>
          )}
        </div>
        <form class="px home-card" onSubmit={create}>
          <h2>{t('สร้างบ้านใหม่', 'Create a house')}</h2>
          <p class="muted">
            {t('คุณเป็นเจ้าของบ้าน แล้วส่งลิงก์ชวนให้เพื่อนในก๊วน', 'As the owner, you can invite friends by link.')}
          </p>
          <label class="field">
            {t('ชื่อบ้าน', 'House name')}
            <input
              value={name}
              maxLength={40}
              placeholder={t('เช่น บ้านก๊วนปากซอย', 'For example, Our clubhouse')}
              onInput={(e) => setName((e.target as HTMLInputElement).value)}
            />
          </label>
          <button class="btn primary" type="submit" disabled={busy}>
            {t('สร้างบ้าน', 'Create house')}
          </button>
        </form>
        <form class="px home-card" onSubmit={open}>
          <h2>{t('มีลิงก์ชวน?', 'Have an invitation?')}</h2>
          <p class="muted">{t('วางลิงก์ที่เพื่อนส่งมา', 'Paste the link your friend sent you.')}</p>
          <label class="field">
            {t('ลิงก์ชวน', 'Invitation link')}
            <input
              value={link}
              placeholder="https://…/h/…?invite=…"
              onInput={(e) => setLink((e.target as HTMLInputElement).value)}
            />
          </label>
          <button class="btn" type="submit">
            {t('เข้าบ้าน', 'Join house')}
          </button>
        </form>
      </section>
      <Support />
      <p class="fine centered">
        {t(
          'ชิปทุกเม็ดใช้ในเกมเท่านั้น ไม่มีมูลค่าเป็นเงิน เติมด้วยเงินจริงหรือแลกเป็นเงินไม่ได้',
          'Game chips have no cash value. They cannot be purchased or exchanged for money.',
        )}{' '}
        · <PrivacyLink>{t('ความเป็นส่วนตัวและการลบข้อมูล', 'Privacy and data deletion (Thai)')}</PrivacyLink>
      </p>
      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        icon="gear"
        title={t('โปรไฟล์ของฉัน', 'My profile')}
        size="sm"
      >
        <ProfileForm title={t('ชื่อและหน้าตา', 'Name and appearance')} onDone={() => setEditing(false)} />
      </Modal>
    </main>
  );
}
