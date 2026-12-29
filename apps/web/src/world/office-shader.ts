// The shaders of the 3D office. Light is worked out for every pixel in linear colour: one sun (or moon) with soft
// shadows, light from the sky and the ground, lamps from a map of the floor, and a surface for each material that is
// computed from its place in the house. There are no picture files; the only pictures are the sprites a house already
// shows (paintings, rugs, screens), painted on one sheet by office-picture.ts.
import { M } from './office-mesh';

/** Where the sun stands (toward it). Shadows fall to the right and a little away from the viewer. */
const SUN = [-0.42, 0.33, 0.845] as const;
/** How far the sun's ray moves sideways for each pixel of height, on its way down to the floor. */
export const SLANT = [-SUN[0] / SUN[2], -SUN[1] / SUN[2]] as const;
/** Heights are stored as (z + LIFT) / TALL. */
const TALL = '128.';
const LIFT = '8.';

type Row = readonly [number, number, number, number];
type Recipe = {
  /** Pattern: cell width and height (px), how much every row is shifted (2: at random), the width of the joint. */
  grid?: Row;
  /** How much cells differ, how strong the grain is, how large it is, how rough it feels. */
  look?: Row;
  /** Roughness, reflection straight on, how far light wraps around or shines through, metal. */
  feel?: Row;
};

// Sizes are in map pixels: 16 to a tile, about one metre.
const RECIPES: Partial<Record<keyof typeof M, Recipe>> = {
  matte: { look: [0, 0.05, 0.05, 0.1] },
  wood: { look: [0, 0.34, 0.028, 0.18], feel: [0.52, 0.04, 0, 0] },
  metal: { look: [0, 0.06, 0.03, 0.05], feel: [0.3, 0.5, 0, 0.75] },
  gloss: { feel: [0.24, 0.045, 0.05, 0] },
  cloth: { look: [0, 0.13, 0.42, 0.3], feel: [0.95, 0.03, 0.25, 0] },
  leaf: { look: [0, 0.4, 0.085, 0.5], feel: [0.8, 0.035, 0.6, 0] },
  skin: { feel: [0.55, 0.03, 0.35, 0] },
  hair: { look: [0, 0.55, 0.2, 0.45], feel: [0.46, 0.045, 0.25, 0] },
  glass: { feel: [0.04, 0.09, 0, 0] },
  sheet: { feel: [0.7, 0.03, 0, 0] },
  stone: { look: [0, 0.16, 0.05, 0.35], feel: [0.85, 0.03, 0, 0] },
  soil: { look: [0, 0.55, 0.12, 1.3] },
  plank: { grid: [62, 5.34, 2, 0.2], look: [0.3, 0.3, 0.026, 0.16], feel: [0.42, 0.04, 0, 0] },
  tile: { grid: [16, 16, 0, 0.3], look: [0.07, 0.07, 0.03, 0.05], feel: [0.2, 0.045, 0, 0] },
  slab: { grid: [32, 16, 0.5, 0.36], look: [0.12, 0.16, 0.05, 0.4], feel: [0.85, 0.03, 0, 0] },
  brick: { grid: [10.7, 5.34, 0.5, 0.34], look: [0.24, 0.16, 0.06, 0.4], feel: [0.85, 0.03, 0, 0] },
  herring: { grid: [16, 4, 0, 0.18], look: [0.26, 0.26, 0.026, 0.14], feel: [0.42, 0.04, 0, 0] },
  check: { grid: [8, 8, 0, 0.12], look: [0.05, 0.08, 0.03, 0.05], feel: [0.24, 0.045, 0, 0] },
  plate: { grid: [16, 16, 0, 0.34], look: [0.06, 0.08, 0.04, 0.08], feel: [0.34, 0.12, 0, 0.35] },
  grass: { look: [0, 0.24, 0.041, 0.8], feel: [0.95, 0.02, 0.3, 0] },
  loose: { look: [0, 0.3, 0.09, 0.9], feel: [0.95, 0.02, 0, 0] },
  water: { look: [0, 0.1, 0.012, 0.5], feel: [0.05, 0.06, 0, 0] },
  board: { grid: [5.34, 400, 0, 0.24], look: [0.2, 0.34, 0.028, 0.16], feel: [0.55, 0.04, 0, 0] },
  rib: { grid: [4, 400, 0, 0.5], look: [0.03, 0.05, 0.05, 0.1], feel: [0.6, 0.04, 0, 0] },
  wallTile: { grid: [8, 8, 0, 0.18], look: [0.03, 0.05, 0.03, 0.05], feel: [0.16, 0.045, 0, 0] },
  rug: { look: [0, 0.22, 0.34, 0.8], feel: [0.95, 0.03, 0.2, 0] },
};

export const KINDS = Object.keys(M).length;
/** The recipes as three tables for the vertex shader, one row for each material. */
export function recipeTables() {
  const grid = new Float32Array(KINDS * 4),
    look = new Float32Array(KINDS * 4),
    feel = new Float32Array(KINDS * 4);
  for (const [name, i] of Object.entries(M)) {
    const r = RECIPES[name as keyof typeof M];
    grid.set(r?.grid ?? [0, 0, 0, 0], i * 4);
    look.set(r?.look ?? [0, 0, 0.05, 0], i * 4);
    feel.set(r?.feel ?? [0.8, 0.035, 0, 0], i * 4);
  }
  return { grid, look, feel };
}

const kind = (name: keyof typeof M) => `${M[name]}.`;
const vec3 = (v: readonly number[]) => `vec3(${v.map((n) => n.toFixed(4)).join(',')})`;

/** Heights seen from the sun (or from straight above): the highest thing on every ray, in 16 bits. */
export const castVertex = `
attribute vec3 pos;
uniform vec3 area;
uniform vec2 slant;
varying float z;
void main() {
  z = (pos.z + ${LIFT}) / ${TALL};
  gl_Position = vec4((pos.xy + pos.z * slant - area.xy) * area.z * 2., 1. - 2. * z, 1.);
}`;
export const castFragment = `
precision highp float;
varying float z;
void main() {
  float a = floor(z * 255.) / 255.;
  gl_FragColor = vec4(a, (z - a) * 255., 0., 1.);
}`;

/** One rectangle over a whole texture. */
export const fullVertex = `
attribute vec2 pos;
varying vec2 uv;
void main() {
  uv = pos * .5 + .5;
  gl_Position = vec4(pos, 0., 1.);
}`;
const high = (map: string) => `
float high(vec2 p) { vec4 t = texture2D(${map}, p); return (t.x + t.y / 255.) * ${TALL} - ${LIFT}; }`;

/** The widest edge of a shadow, to each side (px). */
const REACH = '2.3';
/** How much the height of what throws a shadow may vary around one spot, as the map stores it (px). */
const VARY = '24.';
/**
 * The shadows of everything that stands still, worked out once for the house. How much sun reaches the floor (x) and the
 * height of a table (y): the higher the thing that throws the shadow, the softer its edge. For all other heights the mean height
 * of what is in the way (z), and how much that varies around the spot (w).
 */
export const shadeFragment = (taps: number) => `
precision highp float;
varying vec2 uv;
uniform sampler2D tall;
uniform float unit;
${high('tall')}
vec2 spot(int i) {
  float a = float(i) * 2.39996;
  return vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / ${taps}.) * unit;
}
float sun(float z, float hits, float lift) {
  if (hits < .5) return 1.;
  if (hits > ${taps}. - .5 && lift > hits * 8.) return 0.;
  float r = clamp(.4 + lift / hits * .055, .5, ${REACH});
  float s = 0.;
  for (int i = 0; i < ${taps}; i++) s += step(z, high(uv + spot(i) * r));
  return 1. - s / ${taps}.;
}
void main() {
  float mean = 0., square = 0.;
  vec4 all = vec4(0.);
  for (int i = 0; i < ${taps}; i++) {
    float h = high(uv + spot(i) * ${REACH});
    mean += h;
    square += h * h;
    vec2 hit = step(vec2(1.3, 14.3), vec2(h));
    all += vec4(hit, hit * (h - vec2(0., 13.)));
  }
  mean /= ${taps}.;
  gl_FragColor = vec4(sun(1.3, all.x, all.z), sun(14.3, all.y, all.w), (mean + ${LIFT}) / ${TALL},
    sqrt(max(0., square / ${taps}. - mean * mean)) / ${VARY});
}`;

/**
 * How open every spot of the house is to the sky, from the heights seen from above: at the floor, at the height of a table,
 * and on top of whatever stands there (the fourth number is that height).
 */
export const openFragment = (taps: number) => `
precision highp float;
varying vec2 uv;
uniform sampler2D tall;
uniform float texel;
${high('tall')}
void main() {
  float top = max(0., high(uv));
  vec3 z = vec3(0., 13., top + .3);
  vec3 shut = vec3(0.);
  float all = 0.;
  for (int i = 0; i < ${taps}; i++) {
    float f = (float(i) + .5) / ${taps}.;
    float r = 1.2 + 24. * f * f;
    float a = float(i) * 2.39996;
    float h = high(uv + vec2(cos(a), sin(a)) * r * texel);
    float w = 1.25 - f;
    shut += w * clamp((h - z) / (r * 1.15 + 1.), 0., 1.);
    all += w;
  }
  gl_FragColor = vec4(1. - shut / all, (top + ${LIFT}) / ${TALL});
}`;

/**
 * Light on the floor from above: every lamp is a soft pool, every lit room an even rectangle. Added up in one texture, whose
 * fourth number says where people throw shadows.
 */
export const poolVertex = `
attribute vec4 spot;
attribute vec4 tint;
uniform vec3 area;
varying vec2 uv;
varying vec4 c;
void main() {
  uv = spot.zw;
  c = tint;
  gl_Position = vec4((spot.xy - area.xy) * area.z * 2., 0., 1.);
}`;
export const poolFragment = `
precision highp float;
varying vec2 uv;
varying vec4 c;
void main() {
  float d = dot(uv, uv);
  float pool = 1. / (1. + 7. * d) * pow(max(0., 1. - d), 1.5);
  vec2 e = 1. - smoothstep(vec2(.8), vec2(1.02), abs(uv));
  gl_FragColor = vec4(c.rgb * mix(pool, e.x * e.y, c.a), 1.);
}`;

const sceneShared = `
uniform mat4 vp;
uniform float sink[13];
`;

export const sceneVertex = `
attribute vec3 pos;
attribute vec4 turn;
attribute vec4 tint;
attribute vec2 more;
${sceneShared}
uniform vec4 grid[${KINDS}], look[${KINDS}], feel[${KINDS}];
varying vec3 at, own, normal;
varying vec4 color, cells, grain, body, extra;
vec3 linear(vec3 c) { return c * (c * (c * .305306 + .682171) + .012523); }
void main() {
  int k = int(tint.a * 255. + .5);
  own = at = pos;
  at.z -= sink[int(turn.w * 127. + .5)];
  normal = turn.xyz;
  color = vec4(linear(tint.rgb), tint.a * 255.);
  cells = grid[k];
  grain = look[k];
  body = feel[k];
  float two = floor(more.x * 65535. + .5);
  extra = vec4(more, 0., 0.);
  // the second colour of a pattern, from 16 bits
  if (cells.x > 0.) {
    float r = floor(two / 2048.), g = floor(mod(two, 2048.) / 32.), b = mod(two, 32.);
    extra = vec4(linear(vec3(r / 31., g / 63., b / 31.)), step(.5, two));
  }
  gl_Position = vp * vec4(at, 1.);
}`;

/** What day and night look like: light, haze and how strongly lamps show. */
export interface Mood {
  sun: readonly number[];
  sky: readonly number[];
  ground: readonly number[];
  haze: readonly number[];
  zenith: readonly number[];
  lamps: number;
  glow: number;
}
export const DAY: Mood = {
  sun: [1.32, 1.16, 0.93],
  sky: [0.36, 0.42, 0.52],
  ground: [0.25, 0.215, 0.18],
  haze: [0.5, 0.63, 0.74],
  zenith: [0.2, 0.36, 0.66],
  lamps: 0.5,
  glow: 0.95,
};
export const NIGHT: Mood = {
  sun: [0.16, 0.215, 0.38],
  sky: [0.072, 0.102, 0.205],
  ground: [0.026, 0.03, 0.052],
  haze: [0.028, 0.042, 0.09],
  zenith: [0.02, 0.032, 0.085],
  lamps: 2.0,
  glow: 1.7,
};

const light = `
uniform vec3 eye, area, sunlight, skylight, bounce, haze, zenith;
uniform vec4 home;
uniform vec2 power;
const vec3 L = ${vec3(SUN)};
vec3 heaven(vec3 r) { return mix(haze, zenith, smoothstep(.05, .9, r.z)); }
vec3 finish(vec3 c, vec3 p) {
  // the land dissolves into the haze behind the house
  float away = max(0., length((p.xy - home.xy) * home.zw) - 1.);
  c = mix(haze * 1.15, c, exp(-away * away * 2.6));
  // a gentle film curve, then back to screen colours; the noise hides bands in dark gradients
  c = clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.);
  c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, .9);
  c = pow(c, vec3(1. / 2.2));
  return c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
}`;

/** `quality`: 0 keeps a pixel cheap, 1 has grain and soft shadows, 2 adds relief and shadows that soften with distance. */
export const sceneFragment = (quality: number, slopes: boolean) => `
${slopes ? '#extension GL_OES_standard_derivatives : enable' : ''}
precision highp float;
#define Q ${quality}
varying vec3 at, own, normal;
varying vec4 color, cells, grain, body, extra;
uniform sampler2D tall, shade, open, pools, noise, sheet;
uniform float pixel, texel;
${light}
float dice(vec2 p) { return fract(sin(dot(p, vec2(41.31, 289.17))) * 4375.85); }

#if Q > 0
// The shadows of people. Their heights are drawn again whenever someone moves, and only looked up close to them.
${high('tall')}
#if Q > 1
// How much of the four points of the map around this one lie above z, weighted by how near they are.
float shut(vec2 q, float z) {
  vec2 t = q / texel - .5, f = fract(t), o = (floor(t) + .5) * texel;
  vec4 s = step(vec4(z), vec4(high(o), high(o + vec2(texel, 0.)), high(o + vec2(0., texel)), high(o + texel)));
  return mix(mix(s.x, s.y, f.x), mix(s.z, s.w, f.x), f.y);
}
#endif
float peopled(vec2 q, float z) {
  z += .35;
  float unit = area.z * clamp(.5 + .05 * (high(q) - z), .5, 1.5);
#if Q > 1
  return 1. - (shut(q, z) + shut(q + unit * vec2(.9, .3), z) + shut(q + unit * vec2(-.3, .9), z)
    + shut(q + unit * vec2(-.9, -.3), z) + shut(q + unit * vec2(.3, -.9), z)) / 5.;
#else
  return 1. - (step(z, high(q)) + step(z, high(q + unit * vec2(.9, .3))) + step(z, high(q + unit * vec2(-.3, .9)))
    + step(z, high(q + unit * vec2(-.9, -.3))) + step(z, high(q + unit * vec2(.3, -.9)))) / 5.;
#endif
}
#endif

// How much of the sun reaches this spot. (crowd: someone's shadow may fall here)
float sunny(vec3 p, vec3 n, float crowd) {
  p += n * 1.15;
  vec2 q = (p.xy + p.z * vec2(${SLANT.map((n) => n.toFixed(4)).join(',')}) - area.xy) * area.z + .5;
  vec2 e = abs(q - .5);
  float rim = smoothstep(.45, .495, max(e.x, e.y));
  if (rim > .99) return 1.;
  vec4 s = texture2D(shade, q);
  // from the mean height of what is in the way: the part of it that may lie lower than this spot
  float over = s.z * ${TALL} - ${LIFT} - p.z - .6;
  float vary = s.w * ${VARY};
  float lit = over < 0. ? 1. : clamp((vary * vary / (vary * vary + over * over) - .22) * 1.5, 0., 1.);
  if (n.z > .6) {
    lit = mix(s.x, lit, smoothstep(2.4, 3.4, p.z));
    lit = mix(s.y, lit, smoothstep(1.2, 2., abs(p.z - 14.15)));
  }
#if Q > 0
  if (crowd > .5) lit = min(lit, peopled(q, p.z));
#endif
  return max(rim, lit);
}

void main() {
  float k = floor(color.w + .5);
  vec3 v = eye - at;
  float far = length(v);
  v /= far;
  vec3 face = normalize(normal), n = face;
  vec3 c = color.rgb;
  float foot = far * pixel;
  float rough = body.x;
  // the surface laid flat: across and up
  vec3 side = abs(n);
  bool lying = side.z > .6;
  vec2 q = lying ? own.xy : vec2(side.x > side.y ? own.y : own.x, own.z);
  float dent = 0.;
  vec2 lean = vec2(0.);
  float seed = 0.;

  if (cells.x > 0.) {
    vec2 p = q;
    if (k == ${kind('herring')}) {
      // blocks laid in steps: one half of the pattern runs along x, the other along y
      vec2 g = floor(p / 4.);
      float m = mod(g.x - g.y, 8.);
      vec2 o = m < 4. ? vec2(m, 0.) : vec2(0., 7. - m);
      vec2 base = (g - o) * 4.;
      vec2 f = p - base;
      vec2 s = m < 4. ? vec2(16., 4.) : vec2(4., 16.);
      vec2 e = min(f, s - f);
      dent = min(e.x, e.y);
      seed = dice(base * .25);
      q = m < 4. ? p : p.yx;
    } else {
      vec2 t = p / cells.xy;
      float row = floor(t.y);
      t.x += cells.z > 1. ? dice(vec2(row, 3.)) * 7. : cells.z * row;
      vec2 id = floor(t);
      vec2 f = t - id;
      vec2 e = (.5 - abs(f - .5)) * cells.xy;
      dent = min(e.x, e.y);
      seed = dice(id);
#if Q > 0
      // the rim of a cell bends down into the joint
      lean = (f - .5) * (1. - smoothstep(.2, 1.2, e)) * .7;
#endif
      if (k == ${kind('check')}) c = mix(c, extra.rgb, mod(id.x + id.y, 2.));
    }
    c *= 1. + (seed - .5) * grain.x;
    float line = (1. - smoothstep(cells.w - foot * .7, cells.w + foot * .9, dent)) * min(1., cells.w * 1.6 / foot);
    c = mix(c, extra.w > .5 && k != ${kind('check')} ? extra.rgb : c * .42, line * .8);
    lean *= (1. - smoothstep(.1, .55, foot));
  }

#if Q > 0
  // (the faint grain of plaster and steel only shows close up)
  if (grain.y > (foot < .6 ? 0. : .065)) {
    vec2 g = q * grain.z;
    bool wood = k == ${kind('wood')} || k == ${kind('plank')} || k == ${kind('board')} || k == ${kind('herring')};
    if (wood) {
      if (k == ${kind('board')} || (k == ${kind('wood')} && extra.y > .5)) q = q.yx;
      g = vec2(q.x * .008, q.y * .13) + seed * 17.3;
    }
    // hair falls in strands
    if (k == ${kind('hair')}) g = vec2(q.x * .17, q.y * .016);
    vec4 t = texture2D(noise, g);
    c *= 1. + (t.x - .5) * grain.y;
#if Q > 1
    lean += (t.yz - .5) * grain.w * (1. - smoothstep(.35, 1.1, foot));
#endif
    if (k == ${kind('grass')} || k == ${kind('leaf')} || k == ${kind('loose')} || k == ${kind('stone')}) {
      // large soft patches, so a lawn is not one colour
      float big = texture2D(noise, own.xy * .0021 + .37).x - .5;
      c *= k == ${kind('grass')} ? 1. + big * vec3(.75, .4, .5) : vec3(1. + big * .22);
    }
    if (k == ${kind('grass')}) {
      // blades close up, and the light and dark of trampled ground a little further away
      // (turned against the first layer, so that the two never repeat together)
      float fine = texture2D(noise, vec2(own.x * .083 + own.y * .061, own.y * .083 - own.x * .061)).x - .5;
      c *= 1. + fine * (.95 - .65 * smoothstep(.2, 1., foot));
    }
#if Q > 1
    if (k == ${kind('leaf')} && foot < 1.) {
      // two layers of small leaves, each turned its own way, with dark gaps between them
      float shape = 0.;
      for (int i = 0; i < 2; i++) {
        vec2 p = q * .4 + float(i) * vec2(.5, .37);
        vec2 id = floor(p);
        float r = dice(id + float(i) * 9.);
        vec2 f = p - id - .5 + (vec2(r, dice(id.yx + 3.)) - .5) * .3;
        float a = r * 6.2832;
        f = vec2(f.x * cos(a) + f.y * sin(a), f.y * cos(a) - f.x * sin(a));
        float d = length(f * vec2(1.05, 1.95 + f.x));
        shape = max(shape, smoothstep(.52, .4, d) * (.7 + .5 * r) * (1. - .22 * smoothstep(.05, .0, abs(f.y))));
      }
      c *= mix(.5 + .72 * shape, 1., smoothstep(.3, 1., foot));
    }
#endif
    if (k == ${kind('water')}) c = mix(c * .8, c * 1.25, smoothstep(.45, .8, t.x));
  }
  if (lying) n = normalize(n - vec3(lean, 0.));
  else if (side.x > side.y) n = normalize(n - vec3(0., lean));
  else n = normalize(n - vec3(lean.x, 0., lean.y));
#endif

  if (k == ${kind('sheet')} || k == ${kind('screen')} || k == ${kind('rug')}) {
    vec4 t = texture2D(sheet, extra.xy);
    c = mix(c, t.rgb * (t.rgb * (t.rgb * .305306 + .682171) + .012523), t.a);
  }

  vec4 lamps = texture2D(pools, (own.xy + n.xy * 7. - area.xy) * area.z + .5);
  float turn = dot(n, L);
  float lit = 0.;
  if (turn > 0.) lit = sunny(own, face, lamps.w);
  // the light that reaches it from the sky, less in corners and under things
  vec2 map = (own.xy + normal.xy * 2.6 - area.xy) * area.z + .5;
  vec4 o = texture2D(open, map);
  float top = o.w * ${TALL} - ${LIFT};
  float low = mix(o.x, o.y, clamp(own.z / 13., 0., 1.));
  low = mix(low, 1., clamp((own.z - 14.) / 20., 0., 1.));
  float clear = lying ? mix(o.z, low, smoothstep(1.5, 4., top - own.z)) : low;
  vec2 inside = step(abs(map - .5), vec2(.497));
  clear = mix(1., clear, inside.x * inside.y);
  clear *= clear;

  float wrap = body.z;
  vec3 sun = sunlight * lit;
  float direct = max(0., (turn + wrap * .4) / (1. + wrap * .4));
  vec3 around = mix(bounce, skylight, n.z * .5 + .5) * mix(.25, 1., clear);
  vec3 lamp = lamps.rgb * power.x * inside.x * inside.y;
  lamp *= (lying ? 1. : .78) * mix(1., .55, smoothstep(16., 60., own.z));
  vec3 matte = c * (1. - body.w);
  vec3 col = matte * (sun * direct + around + lamp * mix(.55, 1., clear));
  // light that shines through leaves and cloth
  col += c * c * sunlight * wrap * .22 * max(0., .35 - turn) * clear;

  // what mirrors: the sun as a soft spot, the sky at a flat angle. (grass, cloth and earth hardly do)
  float gloss = 1. - rough;
  float flat_ = 0.;
  vec3 seen = vec3(0.);
${slopes ? '  vec3 bx = dFdx(normal), by = dFdy(normal);' : ''}
  if (gloss > .12) {
    vec3 mirror = mix(vec3(body.y), c, body.w);
    vec3 h = normalize(L + v);
    float tight = exp2(gloss * 9. + 1.);
    // a surface that bends within one pixel (the round edge of a table) shines weakly instead of sparkling
    float bend = 0.;
${slopes ? '    bend = min(1., dot(bx, bx) + dot(by, by));\n    tight = 1. / (1. / tight + bend);' : ''}
    col += sun * mirror * pow(max(dot(n, h), 0.), tight) * (tight + 6.) * .055 * step(0., turn);
    // (from the shape itself: the rim of a tile that leans away would light up like a mirror)
    flat_ = 1. - max(dot(face, v), 0.);
    flat_ *= flat_ * flat_ * flat_ * flat_ / (1. + bend * 12.);
    seen = heaven(reflect(-v, n)) * mix(.35, 1., clear) + lamp * .35;
    col += seen * (mirror + (1. - mirror) * flat_ * gloss) * (.35 + .65 * gloss);
  }

  if (k == ${kind('view')}) {
    // what a window shows: sky over soft hills, or at night the dark with a few far lights
    float hill = .34 + .5 * (texture2D(noise, vec2(own.x + own.y, 3.) * .0031).x - .5);
    float high_ = clamp((own.z - 12.) / 16., 0., 1.);
    vec3 out_ = mix(zenith * .5 + skylight * .9, haze * 1.35, exp(-3. * max(0., high_ - hill)));
    vec3 land = bounce * vec3(1.1, 2., .75) * (.75 + .6 * texture2D(noise, own.xz * .02 + own.y * .02).x);
    col = mix(land, out_, smoothstep(-.03, .05, high_ - hill)) + seen * flat_;
  }
  if (k == ${kind('glow')} || k == ${kind('screen')}) col = c * power.y + seen * flat_ * .5;
  if (k == ${kind('ring')}) col = c * 1.25;
  gl_FragColor = vec4(finish(col, at), 1.);
}`;

/** What is drawn over the finished picture: glass you look through, soft spots under feet and the bloom of lamps. */
export const clearVertex = `
attribute vec3 pos;
attribute vec4 turn;
attribute vec4 tint;
attribute vec2 more;
${sceneShared}
uniform vec3 eye;
varying vec3 at, normal;
varying vec4 color;
varying vec2 uv;
void main() {
  at = pos;
  at.z -= sink[int(turn.w * 127. + .5)];
  uv = more * 2. - 1.;
  color = tint;
  color.a = floor(tint.a * 255. + .5);
  if (color.a == ${kind('halo')}) {
    // always turned to the viewer, and a little nearer than its lamp
    vec3 v = normalize(eye - at);
    vec3 right = normalize(vec3(-v.y, v.x, 0.));
    at += v * 9. + (right * uv.x + cross(v, right) * uv.y) * turn.x * 127.;
  }
  normal = turn.xyz;
  gl_Position = vp * vec4(at, 1.);
}`;
export const clearFragment = `
precision highp float;
varying vec3 at, normal;
varying vec4 color;
varying vec2 uv;
${light}
void main() {
  float d = max(0., 1. - dot(uv, uv));
  if (abs(color.a - ${kind('blob')}) < .5) {
    float a = .42 * d * d;
    gl_FragColor = vec4(vec3(.03, .025, .05) * a, a);
    return;
  }
  if (abs(color.a - ${kind('halo')}) < .5) {
    gl_FragColor = vec4(color.rgb * color.rgb * d * d * d * power.x * .16, 0.);
    return;
  }
  vec3 v = normalize(eye - at);
  vec3 n = normalize(normal);
  if (dot(n, v) < 0.) n = -n;
  float edge = pow(1. - max(dot(n, v), 0.), 4.);
  vec3 c = color.rgb * color.rgb;
  vec3 h = normalize(L + v);
  float spark = pow(max(dot(n, h), 0.), 240.) * 3.;
  vec3 col = mix(c * (skylight + sunlight * .12), heaven(reflect(-v, n)), .35 + .6 * edge) + sunlight * spark;
  float a = .24 + .6 * edge;
  gl_FragColor = vec4(finish(col, at) * a, a);
}`;
