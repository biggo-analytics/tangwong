import { t } from '../lib/i18n';
import { isNativeApp } from '../lib/standalone';

/** Only a verified public release can turn on the download. Never accept an arbitrary URL from build settings. */
export function MacDownload() {
  const version = import.meta.env.VITE_MAC_VERSION;
  if (!version || !/^\d+\.\d+\.\d+$/.test(version) || isNativeApp()) return null;
  return (
    <a
      class="welcome-button mac-download"
      href={`https://github.com/biggo-analytics/tangwong/releases/download/mac-v${version}/TangWong.dmg`}
      referrerPolicy="no-referrer"
      title={`TangWong ${version} · macOS 14+ · Apple Silicon / Intel`}
    >
      {t('ดาวน์โหลดสำหรับ Mac', 'Download for Mac')}
      <small>macOS 14+</small>
    </a>
  );
}
