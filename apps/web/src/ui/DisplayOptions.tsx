import { useState } from 'preact/hooks';
import { language, setLanguage, t } from '../lib/i18n';
import { installApp, installed, setMode, type Theme, theme } from '../lib/store';
import { Modal } from './common';
import '../styles/preferences.css';

/** Entry and home controls. Native selects keep large touch targets and system keyboard behavior. */
export function DisplayOptions() {
  const [help, setHelp] = useState(false);
  const install = async () => {
    if (!(await installApp())) setHelp(true);
  };
  const title = t('ติดตั้งเป็นแอป', 'Install app');
  return (
    <div class="display-options">
      <select
        aria-label="ภาษา / Language"
        value={language.value}
        onChange={(e) => setLanguage(e.currentTarget.value === 'en' ? 'en' : 'th')}
      >
        <option lang="th" value="th">
          ไทย
        </option>
        <option lang="en" value="en">
          English
        </option>
      </select>
      <select
        aria-label={t('ธีม', 'Theme')}
        value={theme.value}
        onChange={(e) => setMode(e.currentTarget.value as Theme)}
      >
        <option value="system">{t('ตามระบบ', 'System theme')}</option>
        <option value="day">{t('กลางวัน', 'Light')}</option>
        <option value="night">{t('กลางคืน', 'Dark')}</option>
      </select>
      {!installed.value && (
        <button type="button" class="btn sm" onClick={install}>
          {title}
        </button>
      )}
      <Modal open={help} title={title} icon="down" size="sm" onClose={() => setHelp(false)}>
        <div class="install-guide">
          <p>
            {t(
              'บน iPhone หรือ iPad ให้เปิดเว็บใน Safari แตะปุ่มแชร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”',
              'On iPhone or iPad, open this page in Safari. Tap Share, then Add to Home Screen.',
            )}
          </p>
          <p>
            {t(
              'บน Android หรือคอมพิวเตอร์ เปิดเมนูเบราว์เซอร์ แล้วเลือก “ติดตั้งแอป” หรือ “เพิ่มลงในหน้าจอหลัก” หากมีตัวเลือกนี้',
              'On Android or desktop, open the browser menu and choose Install app or Add to Home screen if available.',
            )}
          </p>
          <p class="muted">
            {t(
              'หากใช้บัญชีในเครื่อง ให้ผูกบัญชีก่อนติดตั้งเพื่อเข้าถึงบ้านเดิมในแอป',
              'If you use a guest profile, link a sign-in first so you can access the same houses in the app.',
            )}
          </p>
        </div>
      </Modal>
    </div>
  );
}
