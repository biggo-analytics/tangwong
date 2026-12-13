import * as v from 'valibot';

/** The ninth participant triggers SFU routing. A subscriber needs at most 49 microphones + 8 cameras + 4 shares. */
export const SFU_MIN = 9;
export const SFU_CAMERAS = 8;
export const SFU_SCREENS = 4;
export const SFU_BATCH = 64;
/** Only the SFU answer may describe dozens of incoming tracks. Ordinary house frames keep their 16 KiB limit. */
export const SFU_FRAME = 256 * 1024;
const num = (max: number) => v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(max));
const key = num(2147483647);
const kind = v.picklist(['mic', 'cam', 'screen']);
const mid = v.pipe(v.string(), v.regex(/^[a-zA-Z0-9_-]{1,8}$/));
const sdp = v.pipe(v.string(), v.minLength(1), v.maxLength(240 * 1024));
const source = v.object({ sid: num(65535), rev: key, kind });

/** Session IDs and publication names never cross the browser boundary. */
export const SfuRequest = v.object({
  v: v.literal(1),
  t: v.literal('sfu'),
  req: key,
  epoch: key,
  action: v.variant('op', [
    v.object({ op: v.literal('publish'), sdp, tracks: v.pipe(v.array(v.object({ kind, mid })), v.maxLength(3)) }),
    v.object({ op: v.literal('ready') }),
    v.object({ op: v.literal('pull'), tracks: v.pipe(v.array(source), v.minLength(1), v.maxLength(SFU_BATCH)) }),
    v.object({ op: v.literal('answer'), sdp }),
    v.object({ op: v.literal('trim'), sdp, mids: v.pipe(v.array(mid), v.minLength(1), v.maxLength(SFU_BATCH)) }),
    v.object({ op: v.literal('reset') }),
  ]),
});
export type SfuRequest = v.InferOutput<typeof SfuRequest>;
export type SfuKind = v.InferOutput<typeof kind>;
export type SfuSource = v.InferOutput<typeof source>;
export type SfuMember = { sid: number; rev: number; kinds: SfuKind[] };
export type SfuRoom = {
  scope: string;
  epoch: number;
  members: SfuMember[];
  /** Peers invited to switch or replacing their publication. Only members are eligible for a pull. */
  joining?: number[];
};
export type SfuReply = {
  v: 1;
  t: 'sfu.result';
  req: number;
  ok: boolean;
  stale?: boolean;
  retryReceiver?: boolean;
  sdp?: string;
  mids?: string[];
};
export type SfuMessage = SfuReply | { v: 1; t: 'sfu.room'; room: SfuRoom | null };
