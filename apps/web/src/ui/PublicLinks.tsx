import { t } from '../lib/i18n';

export function PublicLinks() {
  return (
    <>
      <a class="public-link" href="/pricing">
        {t('แพ็กเกจและราคา', 'Pricing')}
      </a>
      <a class="public-link" href="/updates">
        {t('มีอะไรใหม่', 'What’s new')}
      </a>
    </>
  );
}
