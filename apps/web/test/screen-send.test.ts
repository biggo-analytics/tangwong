import { expect, it, vi } from 'vitest';
import { screenBitrate, tuneScreenSender } from '../src/lib/screen-send';

function sender(refuse = false) {
  let params = { encodings: [{}] } as RTCRtpSendParameters;
  const setParameters = vi.fn(async (next: RTCRtpSendParameters) => {
    if (refuse) throw new TypeError('unsupported');
    params = next;
  });
  const getParameters = () => structuredClone(params);
  return { getParameters, setParameters } as unknown as RTCRtpSender & { setParameters: typeof setParameters };
}

it('gives a screen more bits, fewer on a held-back network', () => {
  expect([screenBitrate(false), screenBitrate(true)]).toEqual([2_500_000, 1_200_000]);
});

it('asks the sender to keep the picture size, and only again when the bitrate changes', async () => {
  const s = sender();
  await tuneScreenSender(s, 2_500_000);
  await tuneScreenSender(s, 2_500_000);
  expect(s.setParameters).toHaveBeenCalledOnce();
  expect(s.getParameters()).toMatchObject({
    degradationPreference: 'maintain-resolution',
    encodings: [{ maxBitrate: 2_500_000 }],
  });
  await tuneScreenSender(s, 1_200_000);
  expect(s.getParameters().encodings[0]?.maxBitrate).toBe(1_200_000);
});

it('never fails the call when a browser cannot do it', async () => {
  await expect(tuneScreenSender(sender(true), 2_500_000)).resolves.toBeUndefined();
  await expect(tuneScreenSender({} as RTCRtpSender, 2_500_000)).resolves.toBeUndefined();
});
