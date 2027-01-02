import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { Icon } from './common';
import '../styles/house-settings.css';

// The rows of the house settings: one card for each subject, every row with a round icon.

export function SettingsGroup(props: { title: string; children: ComponentChildren }) {
  return (
    <section class="hs-group">
      <h4>{props.title}</h4>
      <div class="hs-card">{props.children}</div>
    </section>
  );
}

const Face = (props: { icon: string; children: ComponentChildren }) => (
  <>
    <span class="hs-ic">
      <Icon name={props.icon} />
    </span>
    <span class="hs-tx">{props.children}</span>
  </>
);

export function SwitchRow(props: {
  icon: string;
  name: string;
  note: string;
  checked: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      class="hs-row"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.name}
      disabled={props.disabled}
      onClick={props.onClick}
    >
      <Face icon={props.icon}>
        <b>{props.name}</b>
        <small>{props.note}</small>
      </Face>
      <i class="hs-sw" aria-hidden="true" />
    </button>
  );
}

/** A row that goes somewhere else. */
export function GoRow(props: { icon: string; name: string; note: string; onClick: () => void }) {
  return (
    <button type="button" class="hs-row" onClick={props.onClick}>
      <Face icon={props.icon}>
        <b>{props.name}</b>
        <small>{props.note}</small>
      </Face>
      <Icon name="chev" />
    </button>
  );
}

/** A row that opens in place. What is inside exists only while it is open. */
export function ExpandRow(props: {
  icon: string;
  /** The two lines of the row: a `b` and a `small`. */
  label: ComponentChildren;
  danger?: boolean;
  onOpen?: () => void;
  children: ComponentChildren;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div class={`hs-fold${props.danger ? ' red' : ''}`}>
      <button
        type="button"
        class="hs-row"
        aria-expanded={open}
        onClick={() => {
          if (!open) props.onOpen?.();
          setOpen(!open);
        }}
      >
        <Face icon={props.icon}>{props.label}</Face>
        <Icon name="down" />
      </button>
      {open && <div class="hs-in">{props.children}</div>}
    </div>
  );
}
