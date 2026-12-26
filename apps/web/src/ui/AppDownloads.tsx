import { useEffect } from 'preact/hooks';
import { t } from '../lib/i18n';
import { isNativeApp } from '../lib/standalone';
import { MacDownload } from './MacDownload';

const releases = 'https://github.com/biggo-analytics/tangwong/releases/download/';
const version = (value?: string) => (value && /^\d+\.\d+\.\d+$/.test(value) ? value : '');

export function DownloadLink() {
  if (isNativeApp()) return null;
  return (
    <a class="app-jump" href="#downloads">
      {t('ดาวน์โหลดแอป', 'Get the app')} ↓
    </a>
  );
}

export function AppDownloads() {
  useEffect(() => {
    if (location.hash === '#downloads') document.getElementById('downloads')?.scrollIntoView?.();
  }, []);
  if (isNativeApp()) return null;
  const android = version(import.meta.env.VITE_ANDROID_VERSION);
  const windows = version(import.meta.env.VITE_WINDOWS_VERSION);
  const mac = version(import.meta.env.VITE_MAC_VERSION);
  const platforms = [
    {
      name: 'Android',
      build: android,
      format: 'APK',
      file: 'TangWong.apk',
      detail: android
        ? t('Android 8 ขึ้นไป เปิดไฟล์ APK ที่ดาวน์โหลดเพื่อติดตั้ง', 'Android 8 or newer. Open the APK to install it.')
        : t(
            'เปิดเว็บนี้ใน Chrome แล้วเลือกเมนู ⋮ → เพิ่มลงในหน้าจอหลัก',
            'Open this site in Chrome and choose ⋮ → Add to Home screen.',
          ),
    },
    {
      name: 'Windows',
      build: windows,
      format: 'EXE',
      file: 'TangWong-Setup.exe',
      detail: windows
        ? t(
            'Windows 10/11 x64 พร้อม WebView2 ตัวติดตั้งยังไม่มีลายเซ็นผู้เผยแพร่ หากระบบบล็อก ให้ใช้เว็บแทน',
            'Windows 10/11 x64 with WebView2. The installer is unsigned. Use the web app if Windows blocks it.',
          )
        : t(
            'เปิดเว็บนี้ใน Edge แล้วเลือกเมนู … → แอป → ติดตั้งไซต์นี้เป็นแอป',
            'In Edge, choose … → Apps → Install this site as an app.',
          ),
    },
    {
      name: 'Mac',
      build: mac,
      format: 'DMG',
      file: 'TangWong.dmg',
      detail: mac
        ? t(
            'macOS 14 ขึ้นไป เปิดไฟล์ DMG แล้วลาก TangWong ไปที่ Applications',
            'macOS 14 or newer. Open the DMG and drag TangWong to Applications.',
          )
        : t(
            'บน macOS 14 ขึ้นไป เปิดเว็บนี้ใน Safari แล้วเลือกไฟล์ → เพิ่มไปยัง Dock',
            'On macOS 14 or newer, open this site in Safari and choose File → Add to Dock.',
          ),
    },
    {
      name: 'iPhone',
      build: '',
      format: '',
      file: '',
      detail: t(
        'เปิดเว็บนี้ใน Safari แตะแชร์ → เพิ่มไปยังหน้าจอโฮม แล้วแตะเพิ่ม',
        'Open this site in Safari. Tap Share → Add to Home Screen, then Add.',
      ),
    },
  ];
  return (
    <section class="app-downloads welcome-width" id="downloads" aria-labelledby="get-app">
      <h2 id="get-app">{t('ติดตั้งแอปตั้งวง', 'Get TangWong')}</h2>
      <p>
        {t(
          'หากเล่นแบบผู้เยี่ยมชม ให้ผูกบัญชีก่อนย้ายแอป แล้วเข้าสู่ระบบด้วยบัญชีเดิม',
          'Link your guest account before switching apps, then sign in with the same account.',
        )}
      </p>
      <div class="device-list">
        {platforms.map(({ name, build, format, file, detail }) => {
          const url = `${releases + name.toLowerCase()}-v${build}/${file}`;
          return (
            <article key={name}>
              <header>
                <h3>{name}</h3>
                <span>{build ? `${format} · ${build}` : t('เว็บแอป', 'Web app')}</span>
              </header>
              <p>{detail}</p>
              {build && (
                <div class="device-file">
                  {name === 'Mac' ? (
                    <MacDownload />
                  ) : (
                    <a class="welcome-button" referrerPolicy="no-referrer" href={url}>
                      {t('ดาวน์โหลด', 'Download')} {format}
                    </a>
                  )}
                  <a href={`${url}.sha256`} referrerPolicy="no-referrer" aria-label={`${name} SHA-256`}>
                    SHA-256
                  </a>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
