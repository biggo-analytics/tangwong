import type { ComponentChildren } from 'preact';
import { Icon } from './common';

export type Tone = 'accent' | 'lav' | 'leaf' | 'sun' | 'plain';
/** The bell list's tile colours. */
const TONE = { accent: 'sky', lav: 'lav', leaf: 'mint', sun: 'peach', plain: 'plain' } as const;

/** A titled card of rows: the layout of the notification settings, shared by every settings window. */
export function SettingGroup(props: { title: string; children: ComponentChildren }) {
  return (
    <section class="nsgrp">
      <h6>{props.title}</h6>
      <div class="nscard">{props.children}</div>
    </section>
  );
}

/** One row of a settings card: icon, bold label, a one-line hint and the switch. */
export function SettingRow(props: {
  icon: string;
  tone?: Tone;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label class="nsrow">
      <span class={`bp-ic t-${TONE[props.tone ?? 'plain']}`}>
        <Icon name={props.icon} />
      </span>
      <span class="bp-t">
        <b>{props.label}</b>
        <small>{props.hint}</small>
      </span>
      <input
        type="checkbox"
        class="tg"
        aria-label={props.label}
        disabled={props.disabled}
        checked={props.checked}
        onChange={(e) => props.onChange((e.target as HTMLInputElement).checked)}
      />
    </label>
  );
}
