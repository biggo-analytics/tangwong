import { useEffect, useRef, useState } from 'preact/hooks';
import type { LocalMedia } from '../lib/media';
import { Icon, useOutsideClose } from './common';
import '../styles/camera-switch.css';

/**
 * Change camera while it is on: a phone or tablet turns between front and back, a computer picks from a list.
 * Nothing shows when the device has only one camera.
 */
export function CameraSwitch({
  media,
  class: cls,
  label,
  down,
}: {
  media: LocalMedia;
  /** The look of the button, that of its neighbours. */
  class: string;
  /** The words under or beside the icon; without them the button is the icon alone. */
  label?: boolean;
  /** The list opens below the button (a button at the top of a box). */
  down?: boolean;
}) {
  const on = media.cam.value;
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useOutsideClose(open, () => setOpen(false), box);
  // Escape closes the list first, before the screen around it hears the key
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      setOpen(false);
      box.current?.querySelector<HTMLElement>('button')?.focus();
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [open]);
  useEffect(() => {
    setOpen(false);
    if (!on) return;
    let live = true;
    // asked only while the camera is on: before permission the browser names no cameras
    const load = () =>
      void media.devices().then((list) => {
        if (live) setCams(list.filter((d) => d.kind === 'videoinput'));
      });
    load();
    navigator.mediaDevices?.addEventListener?.('devicechange', load);
    return () => {
      live = false;
      navigator.mediaDevices?.removeEventListener?.('devicechange', load);
    };
  }, [on, media]);
  if (!on || cams.length < 2) return null;
  const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  // drawn again when the capture changes, so the tick follows the camera in use
  const using = media.camStream.value ? media.camId || media.camDevice.value : media.camDevice.value;
  return (
    <div class="campick" ref={box}>
      <button
        type="button"
        class={cls}
        aria-label={phone ? 'สลับกล้อง' : 'เลือกกล้อง'}
        title={phone ? 'สลับกล้องหน้าและกล้องหลัง' : 'เลือกกล้อง'}
        aria-haspopup={phone ? undefined : 'listbox'}
        aria-expanded={phone ? undefined : open}
        onClick={() => (phone ? void media.flipCam() : setOpen(!open))}
      >
        <Icon name="swap" />
        {label && <small>{phone ? 'สลับกล้อง' : 'เลือกกล้อง'}</small>}
      </button>
      {open && (
        <div class={down ? 'campop down' : 'campop'} role="listbox" aria-label="กล้องที่ใช้">
          {cams.map((d, i) => (
            <button
              type="button"
              role="option"
              aria-selected={d.deviceId === using}
              key={d.deviceId}
              onClick={() => {
                setOpen(false);
                if (d.deviceId !== using) void media.chooseCam(d.deviceId);
              }}
            >
              <span>{d.label || `กล้อง ${i + 1}`}</span>
              {d.deviceId === using && <Icon name="check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
