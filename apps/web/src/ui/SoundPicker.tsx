import { useEffect, useId, useRef, useState } from 'preact/hooks';
import { t } from '../lib/i18n';
import { SOUND_LIB, type SoundId, soundName } from '../lib/sounds';
import { Icon, useOutsideClose } from './common';

/**
 * Choose one sound of the library for a row of the mixer: a button that opens a list (not a native select).
 * Every option has a ▶ button to hear it; choosing one plays it. The list stays open while a slider is dragged and
 * after choosing, and closes on a press outside it, on Escape, or when the button is pressed again.
 */
export function SoundPicker(p: {
  label: string;
  value: SoundId;
  onPick(id: SoundId): void;
  /** Play a sound of the library at this row's level. */
  onPlay(id: SoundId): void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const uid = useId();
  const selected = Math.max(
    0,
    SOUND_LIB.findIndex((x) => x.id === p.value),
  );

  // presses on the sliders of the mixer do not close the list: it stays open while a level is dragged
  useOutsideClose(open, () => setOpen(false), '.snd-pk, .vmix input[type=range]');

  const show = () => {
    setActive(selected);
    setOpen(true);
  };
  useEffect(() => {
    if (open) list.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    // Escape closes the list and nothing else (the dialog around it would close too); the capture phase gets there first
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [open]);

  const choose = (i: number) => {
    const s = SOUND_LIB[i];
    if (!s) return;
    p.onPick(s.id);
    p.onPlay(s.id);
  };
  const onListKey = (e: KeyboardEvent) => {
    const n = SOUND_LIB.length;
    if (e.key === 'ArrowDown') setActive((active + 1) % n);
    else if (e.key === 'ArrowUp') setActive((active + n - 1) % n);
    else if (e.key === 'Home') setActive(0);
    else if (e.key === 'End') setActive(n - 1);
    else if (e.key === 'Enter' || e.key === ' ') choose(active);
    else if (e.key === 'Tab') setOpen(false);
    else return;
    if (e.key !== 'Tab') e.preventDefault();
  };

  return (
    <div class="snd-pk" ref={root}>
      <button
        type="button"
        ref={button}
        class="snd-dd"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${p.label}: ${soundName(p.value)}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          // closed: open the list; open (the focus has not moved into it yet): the arrows already work
          if (open) onListKey(e);
          else {
            e.preventDefault();
            show();
          }
        }}
      >
        {soundName(p.value)}
        <Icon name="down" />
      </button>
      {open && (
        <div
          ref={list}
          class="snd-menu"
          role="listbox"
          tabIndex={-1}
          aria-label={p.label}
          aria-activedescendant={`${uid}-${active}`}
          onKeyDown={onListKey}
        >
          {SOUND_LIB.map((s, i) => (
            <div key={s.id} class="snd-row" role="presentation" data-active={i === active || undefined}>
              {/* biome-ignore lint/a11y/useKeyWithClickEvents: the listbox handles the keys (arrows, Enter) */}
              <div
                id={`${uid}-${i}`}
                role="option"
                aria-selected={s.id === p.value}
                tabIndex={-1}
                class="snd-opt"
                onClick={() => {
                  setActive(i);
                  choose(i);
                }}
              >
                {t(s.th, s.en)}
              </div>
              <button
                type="button"
                class="snd-pl"
                tabIndex={-1}
                aria-label={t(`ฟัง ${s.th}`, `Listen: ${s.en}`)}
                onClick={() => p.onPlay(s.id)}
              >
                <Icon name="play" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
