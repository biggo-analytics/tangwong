import { signal } from '@preact/signals';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LocalMedia } from '../src/lib/media';
import { CameraSwitch } from '../src/ui/CameraSwitch';

const two = [
  { kind: 'videoinput', deviceId: 'a', label: 'กล้องในเครื่อง' },
  { kind: 'videoinput', deviceId: 'b', label: '' },
  { kind: 'audioinput', deviceId: 'm', label: 'ไมค์' },
] as MediaDeviceInfo[];

function fake(list: MediaDeviceInfo[], on = true) {
  return {
    cam: signal(on),
    camStream: signal({}),
    camDevice: signal(''),
    camId: 'a',
    devices: vi.fn(async () => list),
    chooseCam: vi.fn(async () => {}),
    flipCam: vi.fn(async () => {}),
  };
}

let host: HTMLDivElement;
async function show(media: ReturnType<typeof fake>) {
  host = document.body.appendChild(document.createElement('div'));
  await act(async () => {
    render(<CameraSwitch media={media as unknown as LocalMedia} class="cb" label />, host);
  });
}
const click = (el: Element) => act(() => (el as HTMLButtonElement).click());

afterEach(() => {
  render(null, host);
  host.remove();
  vi.unstubAllGlobals();
});

describe('CameraSwitch', () => {
  it('shows nothing with one camera, or with the camera off', async () => {
    await show(fake(two.slice(0, 1)));
    expect(host.querySelector('button')).toBeNull();
    render(null, host);
    await show(fake(two, false));
    expect(host.querySelector('button')).toBeNull();
  });

  it('lists the cameras on a computer and switches to the one picked', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const media = fake(two);
    await show(media);
    await click(host.querySelector('[aria-label="เลือกกล้อง"]')!);
    const options = [...host.querySelectorAll('[role="option"]')];
    expect(options.map((o) => o.textContent)).toEqual(['กล้องในเครื่อง', 'กล้อง 2']);
    expect(options[0]!.getAttribute('aria-selected')).toBe('true');
    await click(options[1]!);
    expect(media.chooseCam).toHaveBeenCalledWith('b');
    expect(host.querySelector('[role="listbox"]')).toBeNull();
  });

  it('turns between front and back on a phone', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const media = fake(two);
    await show(media);
    await click(host.querySelector('[aria-label="สลับกล้อง"]')!);
    expect(media.flipCam).toHaveBeenCalledOnce();
    expect(host.querySelector('[role="listbox"]')).toBeNull();
  });
});
