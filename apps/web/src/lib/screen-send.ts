/** A shared screen is mostly text and thin lines, so it gets more bits than a camera and keeps its size. */
export const screenBitrate = (reduced: boolean) => (reduced ? 1_200_000 : 2_500_000);

/**
 * Under pressure the encoder should drop frames, not pixels. Browser support varies, so a refusal is ignored:
 * the call goes on with the sender as it was.
 */
export async function tuneScreenSender(sender: RTCRtpSender, maxBitrate: number) {
  try {
    const params = sender.getParameters();
    const encoding = params.encodings?.[0];
    if (params.degradationPreference === 'maintain-resolution' && encoding?.maxBitrate === maxBitrate) return;
    if (encoding) encoding.maxBitrate = maxBitrate;
    params.degradationPreference = 'maintain-resolution';
    await sender.setParameters(params);
  } catch {
    // unsupported here, or the connection closed meanwhile
  }
}
