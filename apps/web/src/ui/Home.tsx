import { HouseNameSchema } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import * as v from 'valibot';
import { api, errorText } from '../lib/api';
import { installApp, installPrompt, knownHouses, me, navigate, rememberHouse, toast } from '../lib/store';
import { Icon, Modal } from './common';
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
    if (!parsed.success) return toast(parsed.issues[0]?.message ?? 'ชื่อบ้านใช้ไม่ได้');
    setBusy(true);
    try {
      const h = await api.createHouse(parsed.output);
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
      toast('ลิงก์ชวนไม่ถูกต้อง ลองคัดลอกมาใหม่ทั้งลิงก์');
    }
  };

  const logout = async () => {
    await api.logout().catch(() => undefined);
    me.value = null;
  };

  return (
    <main class="home">
      <header class="home-head">
        <div class="brand">
          <img src="/icons/icon-192.png" alt="" width={44} height={44} />
          <div>
            <h1>ตั้งวง</h1>
            <p>
              ออฟฟิศพิกเซลน่ารักให้ทีมและเพื่อนมานั่งทำงานด้วยกัน มีห้องส่วนตัวให้เคาะประตู ห้องประชุม แชท คุยเสียง วิดีโอ แชร์จอ และมุมพักเล่นไพ่
            </p>
          </div>
        </div>
        <div class="home-tools">
          {installPrompt.value && (
            <button type="button" class="btn sm" onClick={() => void installApp()}>
              <Icon name="down" /> ติดตั้งเป็นแอป
            </button>
          )}
          <button type="button" class="btn sm" onClick={() => setEditing(true)}>
            {me.value?.name} · แก้โปรไฟล์
          </button>
          <button type="button" class="btn sm" onClick={() => void logout()}>
            ออกจากระบบ
          </button>
        </div>
      </header>

      <section class="home-grid">
        <AccountCard />
        <div class="px home-card">
          <h2>บ้านของฉัน</h2>
          {knownHouses.value.length ? (
            <ul class="house-list">
              {knownHouses.value.map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => navigate(`/h/${h.id}`)}>
                    <b>{h.name}</b>
                    <span>{h.role === 'owner' ? 'เจ้าของบ้าน' : h.role === 'mod' ? 'ผู้ช่วยดูแล' : 'สมาชิก'}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p class="muted">ยังไม่มีบ้าน สร้างบ้านให้ก๊วน หรือเปิดลิงก์ชวนจากเพื่อน</p>
          )}
        </div>
        <form class="px home-card" onSubmit={create}>
          <h2>สร้างบ้านใหม่</h2>
          <p class="muted">คุณเป็นเจ้าของบ้าน แล้วส่งลิงก์ชวนให้เพื่อนในก๊วน</p>
          <label class="field">
            ชื่อบ้าน
            <input
              value={name}
              maxLength={40}
              placeholder="เช่น บ้านก๊วนปากซอย"
              onInput={(e) => setName((e.target as HTMLInputElement).value)}
            />
          </label>
          <button class="btn primary" type="submit" disabled={busy}>
            สร้างบ้าน
          </button>
        </form>
        <form class="px home-card" onSubmit={open}>
          <h2>มีลิงก์ชวน?</h2>
          <p class="muted">วางลิงก์ที่เพื่อนส่งมา</p>
          <label class="field">
            ลิงก์ชวน
            <input
              value={link}
              placeholder="https://…/h/…?invite=…"
              onInput={(e) => setLink((e.target as HTMLInputElement).value)}
            />
          </label>
          <button class="btn" type="submit">
            เข้าบ้าน
          </button>
        </form>
      </section>
      <p class="fine centered">
        ชิปทุกเม็ดใช้ในเกมเท่านั้น ไม่มีมูลค่าเป็นเงิน เติมด้วยเงินจริงหรือแลกเป็นเงินไม่ได้ ·{' '}
        <PrivacyLink>ความเป็นส่วนตัวและการลบข้อมูล</PrivacyLink>
      </p>
      <Modal open={editing} onClose={() => setEditing(false)} icon="gear" title="โปรไฟล์ของฉัน" size="sm">
        <ProfileForm title="ชื่อและหน้าตา" onDone={() => setEditing(false)} />
      </Modal>
    </main>
  );
}
