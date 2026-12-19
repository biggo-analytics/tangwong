import { useState } from 'preact/hooks';
import { language, setLanguage, t } from '../lib/i18n';
import { installApp, installed, setMode, type Theme, theme } from '../lib/store';
import { Modal } from './common';
import { ViewPicker } from './ViewPicker';
import '../styles/preferences.css';

/** Entry and home controls. Native selects keep large touch targets and system keyboard behavior. */
export function LanguagePicker() {
  return (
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
  );
}

export function ThemeSelect() {
  return (
    <select aria-label={t('ธีม', 'Theme')} value={theme.value} onChange={(e) => setMode(e.currentTarget.value as Theme)}>
      <option value="system">{t('ตามระบบ', 'System theme')}</option>
      <option value="day">{t('กลางวัน', 'Light')}</option>
      <option value="night">{t('กลางคืน', 'Dark')}</option>
    </select>
  );
}

export function DisplayOptions({ hideLanguage = false }: { hideLanguage?: boolean }) {
  const [help, setHelp] = useState(false);
  const install = async () => {
    if (!(await installApp())) setHelp(true);
  };
  const title = t('ติดตั้งเป็นแอป', 'Install app');
  return (
    <div class="display-options">
      {!hideLanguage && <LanguagePicker />}
      <ThemeSelect />
      <ViewPicker />
      {!installed.value && (
        <button type="button" class="btn sm" onClick={install}>
          {title}
        </button>
      )}
      <Modal open={help} title={title} icon="down" size="sm" onClose={() => setHelp(false)}>
        <div class="install-guide">
          <p>
            {t(
              'หากใช้บัญชีในเครื่อง ให้ผูกบัญชีก่อนติดตั้ง แล้วลงชื่อเข้าใช้ด้วยบัญชีเดิมในแอป',
              'Using a guest profile? Link a sign-in before installing, then sign in with that account in the app.',
            )}
          </p>
          <h3>Safari</h3>
          <p>
            <strong>iPhone / iPad</strong>{' '}
            {t(
              'แตะแชร์ → เพิ่มไปยังหน้าจอโฮม เลือก “เปิดเป็นเว็บแอป” หากมี แล้วแตะเพิ่ม',
              'Tap Share → Add to Home Screen. Turn on “Open as Web App” if available, then tap Add.',
            )}
          </p>
          <p class="fine">
            {t(
              'บน iOS 16.4 ขึ้นไป เปิดแอปจากไอคอนแล้วเปิดแจ้งเตือนที่รูประฆังในบ้านได้ หากมีตัวเลือกนี้',
              'On iOS 16.4 or later, launch from the Home Screen and enable notifications from the house bell if available.',
            )}
          </p>
          <p>
            <strong>Mac</strong>{' '}
            {t(
              'บน macOS Sonoma 14 ขึ้นไป เลือก ไฟล์ → เพิ่มไปยัง Dock แล้วเปิดจาก Dock',
              'On macOS Sonoma 14 or later, choose File → Add to Dock. Launch from the Dock.',
            )}
          </p>
          <h3>{t('เบราว์เซอร์อื่น', 'Other browsers')}</h3>
          <p>
            {t(
              'เปิดเมนูเบราว์เซอร์ แล้วเลือก “ติดตั้งแอป” หรือ “เพิ่มลงในหน้าจอหลัก” หากมีตัวเลือกนี้',
              'Open the browser menu and choose Install app or Add to Home screen if available.',
            )}
          </p>
        </div>
      </Modal>
    </div>
  );
}
