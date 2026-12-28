import type { ComponentChildren } from 'preact';
import { useEffect } from 'preact/hooks';
import { t } from '../lib/i18n';
import { isNativeApp } from '../lib/standalone';

export function DownloadLink() {
  return isNativeApp() ? null : (
    <a class="app-jump" href="#downloads">
      {t('ดาวน์โหลดแอป', 'Get the app')} ↓
    </a>
  );
}

function device(name: string, web: string, version = '', file = '', install = '') {
  const ready = /^\d+\.\d+\.\d+$/.test(version);
  const url = `https://github.com/biggo-analytics/tangwong/releases/download/${name.toLowerCase()}-v${version}/${file}`;
  const format = file.slice(-3).toUpperCase();
  const mac = name === 'Mac';
  const androidNotifications = name === 'Android' && version === '0.1.2';
  return (
    <article>
      <header>
        <h3>{name}</h3>
        <span>{ready ? `${format} · ${version}` : t('เว็บแอป', 'Web app')}</span>
      </header>
      <p>{ready ? install : web}</p>
      {androidNotifications && (
        <p>{t('เปิดการแจ้งเตือนจากบ้านได้ที่รูปกระดิ่ง', 'Use the bell to turn on house notifications.')}</p>
      )}
      {ready && (
        <div class="device-file">
          <a class={mac ? 'welcome-button mac-download' : 'welcome-button'} referrerPolicy="no-referrer" href={url}>
            {mac ? t('ดาวน์โหลดสำหรับ Mac', 'Download for Mac') : `${t('ดาวน์โหลด', 'Download')} ${format}`}
          </a>
          <a href={`${url}.sha256`} referrerPolicy="no-referrer" aria-label={`${name} SHA-256`}>
            SHA-256
          </a>
        </div>
      )}
    </article>
  );
}

export function AppDownloads({ children }: { children?: ComponentChildren }) {
  useEffect(() => {
    if (location.hash === '#downloads') document.getElementById('downloads')?.scrollIntoView?.();
  }, []);
  if (isNativeApp()) return null;
  return (
    <section class="app-downloads welcome-width" id="downloads" aria-labelledby="get-app">
      <h2 id="get-app">{t('ติดตั้งแอปตั้งวง', 'Get TangWong')}</h2>
      <p>
        {t(
          'ผู้เยี่ยมชมควรผูกบัญชีก่อนย้ายแอป แล้วเข้าสู่ระบบด้วยบัญชีเดิม',
          'Link your guest account first, then sign in with it in the app.',
        )}
      </p>
      <div class="device-list">
        {device(
          'Android',
          t('Chrome ⋮ → เพิ่มลงในหน้าจอหลัก', 'Chrome ⋮ → Add to Home screen'),
          import.meta.env.VITE_ANDROID_VERSION,
          'TangWong.apk',
          t('Android 8 ขึ้นไป เปิดไฟล์ APK เพื่อติดตั้ง', 'Android 8+ · Open the APK to install.'),
        )}
        {device(
          'Windows',
          t('Edge → แอป → ติดตั้งไซต์นี้เป็นแอป', 'Edge → Apps → Install this site as an app'),
          import.meta.env.VITE_WINDOWS_VERSION,
          'TangWong-Setup.exe',
          t(
            'Windows 10/11 x64 พร้อม WebView2 ตัวติดตั้งยังไม่มีลายเซ็นผู้เผยแพร่ หากระบบบล็อก ให้ใช้เว็บแทน',
            'Windows 10/11 x64 with WebView2. Unsigned installer. If blocked, use the web app.',
          ),
        )}
        {device(
          'Mac',
          t('macOS 14+ เปิด Safari → ไฟล์ → เพิ่มไปยัง Dock', 'macOS 14+ · Safari → File → Add to Dock'),
          import.meta.env.VITE_MAC_VERSION,
          'TangWong.dmg',
          t(
            'macOS 14+ เปิด DMG แล้วลาก TangWong ไปที่ Applications',
            'macOS 14+ · Open the DMG and drag TangWong to Applications.',
          ),
        )}
        {device('iPhone', t('เปิด Safari → แชร์ → เพิ่มไปยังหน้าจอโฮม', 'Safari → Share → Add to Home Screen'))}
      </div>
      {children}
    </section>
  );
}
