import type { ComponentChildren } from 'preact';

/** A titled card of rows: the layout of the notification settings, shared by every settings window. */
export function SettingGroup(props: { title: string; children: ComponentChildren }) {
  return (
    <section class="nsgrp">
      <h6>{props.title}</h6>
      <div class="nscard">{props.children}</div>
    </section>
  );
}
