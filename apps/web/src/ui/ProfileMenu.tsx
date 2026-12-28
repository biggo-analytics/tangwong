import { SIGN_IN_NAMES } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api } from '../lib/api';
import { t } from '../lib/i18n';
import { me } from '../lib/store';
import { Icon, useOutsideClose } from './common';
import '../styles/profile-menu.css';

type Links = Awaited<ReturnType<typeof api.links>>;

/** What the menu says about the sign-in: the first e-mail (and how many other accounts), else the provider's name. */
export function signInLine(links: Links | null): string {
  if (!links?.length) return '';
  const first = links.find((l) => l.email);
  if (first?.email) {
    const more = links.length - 1;
    return more > 0 ? `${first.email} · ${t(`อีก ${more} บัญชี`, `${more} more`)}` : first.email;
  }
  const l = links[0]!;
  return t(
    `เข้าสู่ระบบด้วย ${SIGN_IN_NAMES[l.provider] ?? l.provider}`,
    `Signed in with ${SIGN_IN_NAMES[l.provider] ?? l.provider}`,
  );
}

/**
 * The picture and name at the top of the home page: opens a small menu with the profile, the account window and
 * sign out. The e-mail in its head comes from the person's own linked accounts, and only they can ask for it.
 */
export function ProfileMenu(props: {
  name: string;
  portrait: ComponentChildren;
  onProfile: () => void;
  onAccount: () => void;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<Links | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const uid = me.value?.uid;
  useOutsideClose(open, () => setOpen(false), root);
  // the linked accounts load the first time the menu opens, and again for another person
  useEffect(() => setLinks(null), [uid]);
  useEffect(() => {
    if (!open || links) return;
    let live = true;
    api
      .links()
      .then((l) => live && me.peek()?.uid === uid && setLinks(l))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [open, links, uid]);
  useEffect(() => {
    if (open) root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);
  const close = (back = true) => {
    setOpen(false);
    if (back) trigger.current?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === 'Tab') return close(false);
    const items = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    items[(next + items.length) % items.length]?.focus();
  };
  const pick = (go: () => void) => () => {
    close(false);
    go();
  };
  const line = signInLine(links);
  return (
    <div class="profile-menu" ref={root}>
      <button
        type="button"
        ref={trigger}
        class="lobby-profile"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${props.name} · ${t('เมนูบัญชี', 'Account menu')}`}
        onClick={() => setOpen(!open)}
      >
        {props.portrait}
        <bdi>{props.name}</bdi>
        <span class="acm-down">
          <Icon name="down" />
        </span>
      </button>
      {open && (
        <div class="acm-pop" role="menu" onKeyDown={onKey} aria-label={t('เมนูบัญชี', 'Account menu')}>
          <div class="acm-head">
            {props.portrait}
            <span>
              <b dir="auto">{props.name}</b>
              {line && <small dir="auto">{line}</small>}
            </span>
          </div>
          <button type="button" role="menuitem" class="acm-row" onClick={pick(props.onProfile)}>
            <span class="bp-ic t-lav">
              <Icon name="pencil" />
            </span>
            <span class="bp-t">
              <b>{t('โปรไฟล์', 'Profile')}</b>
              <small>{t('ชื่อและหน้าตา', 'Name and appearance')}</small>
            </span>
          </button>
          <button type="button" role="menuitem" class="acm-row" onClick={pick(props.onAccount)}>
            <span class="bp-ic t-sky">
              <Icon name="shield" />
            </span>
            <span class="bp-t">
              <b>{t('บัญชีของฉัน', 'My account')}</b>
              <small>{t('อีเมล การเข้าสู่ระบบ', 'Email and sign-in')}</small>
            </span>
          </button>
          <hr />
          <button type="button" role="menuitem" class="acm-row" onClick={pick(props.onSignOut)}>
            <span class="bp-ic t-peach">
              <Icon name="door" />
            </span>
            <span class="bp-t">
              <b>{t('ออกจากระบบ', 'Sign out')}</b>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
