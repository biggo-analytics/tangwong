import * as v from 'valibot';

/** Avatar palettes shared by server validation and client rendering. Indexes are stored, never raw colors. */
export const SKINS = ['#F3D0AA', '#F1C9A2', '#E9B88C', '#E2AE80', '#D9A276', '#C98F66'] as const;
export const HAIRS = ['#151515', '#2B1D16', '#4A2A1A', '#6B3B2A', '#8A5A2B', '#C9CDD3', '#D9D9DE', '#7A55C0'] as const;
export const SHIRTS = [
  '#2D4BA0',
  '#C8372D',
  '#E7B12F',
  '#2F9D57',
  '#7A55C0',
  '#E5859B',
  '#EEF1F4',
  '#1E2136',
  '#3FA7B5',
  '#F08A3C',
  '#6E8BC7',
  '#8A6A4A',
] as const;
export const HAIR_STYLES = ['short', 'long', 'bob', 'bun', 'spiky', 'bald'] as const;
export const PATTERNS = ['none', 'stripe', 'flower'] as const;

const idx = (n: number) => v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(n - 1));

/** Layered-sprite catalog sizes (apps/web/src/art/chars.json lists the parts in this order). */
export const BODY_COUNT = 9;
export const EYES_COUNT = 7;
export const OUTFIT_COUNT = 132;
export const HAIR_COUNT = 200;
export const ACC_COUNT = 84;

/** Layered character: indexes into the catalog lists; acc -1 = no accessory. Optional so old looks stay valid. */
export const LayeredLookSchema = v.object({
  body: idx(BODY_COUNT),
  eyes: idx(EYES_COUNT),
  outfit: idx(OUTFIT_COUNT),
  hair: idx(HAIR_COUNT),
  acc: v.pipe(v.number(), v.integer(), v.minValue(-1), v.maxValue(ACC_COUNT - 1)),
});
export type LayeredLook = v.InferOutput<typeof LayeredLookSchema>;

export const LookSchema = v.object({
  skin: idx(SKINS.length),
  hair: idx(HAIRS.length),
  style: v.picklist(HAIR_STYLES),
  shirt: idx(SHIRTS.length),
  pattern: v.picklist(PATTERNS),
  lz: v.optional(LayeredLookSchema),
});
export type Look = v.InferOutput<typeof LookSchema>;

/**
 * Sign-in providers the server can offer, in the order their buttons appear. The server offers one only when its
 * client id and secret are configured (`GET /api/auth/providers`).
 */
export const SIGN_IN_PROVIDERS = ['line', 'google', 'facebook', 'discord', 'microsoft', 'github'] as const;
export type SignInProvider = (typeof SIGN_IN_PROVIDERS)[number];
export const SIGN_IN_NAMES: Record<SignInProvider, string> = {
  line: 'LINE',
  google: 'Google',
  facebook: 'Facebook',
  discord: 'Discord',
  microsoft: 'Microsoft',
  github: 'GitHub',
};

export const DEFAULT_LOOK: Look = { skin: 2, hair: 1, style: 'short', shirt: 0, pattern: 'none' };

/** Display names: 1–24 visible characters, no control characters. */
export const NameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, 'ใส่ชื่อก่อน'),
  v.maxLength(24, 'ชื่อยาวได้ไม่เกิน 24 ตัวอักษร'),
  v.regex(/^[^\p{Cc}]+$/u, 'ชื่อมีอักขระที่ใช้ไม่ได้'),
);

export const HouseNameSchema = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1, 'ตั้งชื่อบ้านก่อน'),
  v.maxLength(40, 'ชื่อบ้านยาวได้ไม่เกิน 40 ตัวอักษร'),
  v.regex(/^[^\p{Cc}]+$/u, 'ชื่อบ้านมีอักขระที่ใช้ไม่ได้'),
);

export const ProfileSchema = v.object({ name: NameSchema, look: LookSchema });
export type Profile = v.InferOutput<typeof ProfileSchema>;
