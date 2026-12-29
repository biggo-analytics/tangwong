import type { ComponentChildren } from 'preact';
import { language, t } from '../lib/i18n';
import { LanguagePicker, ThemeSelect } from './DisplayOptions';
import '../styles/landing.css';

/**
 * The bar on top of every page outside a house: the name (a link home) and what the page lets people choose, which is
 * the language and the theme unless it says otherwise.
 */
export function OutsideHead({ children }: { children?: ComponentChildren }) {
  return (
    <header lang={language.value}>
      <div class="outside-bar">
        <a class="welcome-brand" href="/" aria-label={t('ตั้งวง หน้าแรก', 'TangWong home')}>
          <img width={40} height={40} src="/icons/welcome-house.png" alt="" />
          {t('ตั้งวง', 'TangWong')}
        </a>
        <div class="display-options">
          {children ?? (
            <>
              <LanguagePicker />
              <ThemeSelect />
            </>
          )}
        </div>
      </div>
    </header>
  );
}
