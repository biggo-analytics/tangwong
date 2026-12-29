// Draws the 3D office with WebGL. The maps of light (shadows, how open each spot is, the pools under lamps) are worked out
// when the house changes or the view moves to another part of it; a frame then only redraws the people's shadows and the picture.
import type { OfficeFrame } from './office-camera';
import { type Batch, Geometry, type Paint, type Part, STRIDE } from './office-mesh';
import { LEVELS, type Quality } from './office-quality';
import {
  castFragment,
  castVertex,
  clearFragment,
  clearVertex,
  DAY,
  fullVertex,
  type Mood,
  NIGHT,
  openFragment,
  poolFragment,
  poolVertex,
  recipeTables,
  SLANT,
  sceneFragment,
  sceneVertex,
  shadeFragment,
} from './office-shader';

export type Bounds = { x0: number; y0: number; x1: number; y1: number };
/** Light on the floor: a round pool from a lamp, or (`even`) a rectangle lit from wall to wall. `room` keeps it inside its walls. */
export interface Pool {
  x: number;
  y: number;
  rx: number;
  ry: number;
  color: Paint;
  power: number;
  even?: boolean;
  room?: Bounds;
  /** On only at night (the lamps in the ceilings; a lamp someone switched on burns by day too). */
  dusk?: boolean;
}
/** A house ready to draw. */
export interface OfficeScene {
  mesh: Geometry;
  pools: Pool[];
  bounds: Bounds;
  /** The painted pictures of this house (paintings, rugs, screens), or null before the sprites have loaded. */
  sheet: HTMLCanvasElement | null;
}

/** Smooth noise that repeats without a seam: height, its slope across and down, and plain noise. */
export function noisePixels(size: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);
  let seed = 20250;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let cells = 8, power = 0.5; cells <= size / 2; cells *= 2, power *= 0.62) {
    const grid = Float32Array.from({ length: cells * cells }, random);
    const step = cells / size;
    for (let y = 0; y < size; y++) {
      const v = y * step,
        row = v | 0;
      const fy = v - row,
        ty = fy * fy * (3 - 2 * fy);
      const r0 = row * cells,
        r1 = ((row + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const u = x * step,
          col = u | 0;
        const fx = u - col,
          tx = fx * fx * (3 - 2 * fx);
        const next = (col + 1) % cells;
        const a = grid[r0 + col]! + (grid[r0 + next]! - grid[r0 + col]!) * tx,
          b = grid[r1 + col]! + (grid[r1 + next]! - grid[r1 + col]!) * tx;
        height[y * size + x]! += (a + (b - a) * ty - 0.5) * power;
      }
    }
  }
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const byte = (n: number) => Math.max(0, Math.min(255, 128 + n * 128));
      out[i] = byte(at(x, y) * 1.7);
      out[i + 1] = byte((at(x + 1, y) - at(x - 1, y)) * 5);
      out[i + 2] = byte((at(x, y + 1) - at(x, y - 1)) * 5);
      out[i + 3] = random() * 255;
    }
  return out;
}

/** The part of the house the light maps cover: all of it when that is sharp enough, else a square around the view. */
export function lightArea(frame: { cx: number; cy: number; distance: number }, b: Bounds) {
  const whole = Math.max(b.x1 - b.x0, b.y1 - b.y0) + 96;
  const need = Math.max(720, Math.min(3200, frame.distance * 2.5));
  if (whole <= Math.max(1500, need)) return { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, size: whole, whole: true };
  // a few fixed sizes, so a small zoom does not redraw the maps
  let size = 1200;
  while (size < need) size *= 1.5;
  return { x: frame.cx, y: frame.cy, size, whole: false };
}

/** The corners of a pool cut to its room: place, then the point inside the pool (-1 to 1). */
export function poolCorners(p: Pool): [number, number, number, number][] {
  const x0 = Math.max(p.x - p.rx, p.room?.x0 ?? Number.NEGATIVE_INFINITY),
    x1 = Math.min(p.x + p.rx, p.room?.x1 ?? Number.POSITIVE_INFINITY),
    y0 = Math.max(p.y - p.ry, p.room?.y0 ?? Number.NEGATIVE_INFINITY),
    y1 = Math.min(p.y + p.ry, p.room?.y1 ?? Number.POSITIVE_INFINITY);
  if (x0 >= x1 || y0 >= y1) return [];
  const at = (x: number, y: number): [number, number, number, number] => [x, y, (x - p.x) / p.rx, (y - p.y) / p.ry];
  return [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y0), at(x1, y1), at(x0, y1)];
}

/** Which stretches of the index buffer a view needs: the parts whose box reaches into it, joined where they touch. */
export function inView(parts: readonly Part[], m: ArrayLike<number>): [from: number, count: number][] {
  const out: [number, number][] = [];
  for (const { from, count, min, max } of parts) {
    // (walls may sink, so a box reaches further down than its shapes)
    const mid = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] - SUNK + max[2]) / 2];
    const half = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2] + SUNK) / 2];
    let seen = true;
    // the four sides of the view: w + x, w - x, w + y and w - y must not all be negative
    for (const [row, k] of SIDES) {
      let far = m[15]! + k * m[12 + row]!;
      for (let i = 0; i < 3; i++) {
        const n = m[i * 4 + 3]! + k * m[i * 4 + row]!;
        far += n * mid[i]! + Math.abs(n) * half[i]!;
      }
      if (far < 0) {
        seen = false;
        break;
      }
    }
    if (!seen) continue;
    const last = out[out.length - 1];
    if (last && last[0] + last[1] === from) last[1] += count;
    else out.push([from, count]);
  }
  return out;
}
const SUNK = 48;
const SIDES = [
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
] as const;

const NAMES = ['pos', 'turn', 'tint', 'more'];

export function officeGL(canvas: HTMLCanvasElement) {
  const wish = { alpha: false, powerPreference: 'low-power' } as const;
  // Smooth edges take a processor that paints without a graphics card a third of its time: there they are left out.
  const card = canvas.getContext('webgl', { ...wish, antialias: true, failIfMajorPerformanceCaveat: true });
  const gl = card ?? canvas.getContext('webgl', { ...wish, antialias: false });
  if (!gl?.getExtension('OES_element_index_uint')) throw new Error('WebGL unavailable');
  const slopes = !!gl.getExtension('OES_standard_derivatives');

  // compiling takes a moment; where the browser can say when it is done, nobody has to wait for it
  const parallel = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
  const link = (vertex: string, fragment: string, names = NAMES) => {
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    names.forEach((name, i) => void gl.bindAttribLocation(program, i, name));
    gl.linkProgram(program);
    const found = new Map<string, WebGLUniformLocation | null>();
    return {
      program,
      /** The light it was last told about. */
      told: null as unknown,
      get ready(): boolean {
        return !parallel || !!gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR);
      },
      at(name: string) {
        if (!found.size && !gl.getProgramParameter(program, gl.LINK_STATUS))
          throw new Error('Office shader unavailable');
        if (!found.has(name)) found.set(name, gl.getUniformLocation(program, name));
        return found.get(name)!;
      },
    };
  };
  type Program = ReturnType<typeof link>;

  const texture = (unit: number, filter: number, wrap: number = gl.CLAMP_TO_EDGE) => {
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  };
  /** A texture the GPU can draw into, with its own depth when things in it hide each other. */
  const target = (unit: number, size: number, filter: number, deep: boolean) => {
    const t = texture(unit, filter);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const buffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    const depth = deep ? gl.createRenderbuffer() : null;
    if (depth) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    }
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Light map unavailable');
    return {
      size,
      into() {
        gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
        gl.viewport(0, 0, size, size);
      },
      free() {
        gl.deleteFramebuffer(buffer);
        gl.deleteRenderbuffer(depth);
        gl.deleteTexture(t);
      },
    };
  };
  // texture units: heights toward the sun, how open it is, lamp light, noise, pictures, heights from above, and shadows
  const TALL = 0,
    OPEN = 1,
    POOLS = 2,
    NOISE = 3,
    SHEET = 4,
    ABOVE = 5,
    SHADE = 6;

  const cast = link(castVertex, castFragment);
  const pool = link(poolVertex, poolFragment, ['spot', 'tint']);
  const glass = link(clearVertex, clearFragment);
  const buffers = Array.from({ length: 6 }, () => gl.createBuffer()!);
  const [staticVertices, staticIndices, peopleVertices, peopleIndices, square, spots] = buffers as [
    WebGLBuffer,
    WebGLBuffer,
    WebGLBuffer,
    WebGLBuffer,
    WebGLBuffer,
    WebGLBuffer,
  ];
  gl.bindBuffer(gl.ARRAY_BUFFER, square);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  const grain = texture(NOISE, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noisePixels(256));
  gl.generateMipmap(gl.TEXTURE_2D);
  const sheet = texture(SHEET, gl.LINEAR_MIPMAP_LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.generateMipmap(gl.TEXTURE_2D);

  const tables = recipeTables();
  let level: Quality = 2;
  let made: {
    tall: ReturnType<typeof target>;
    shade: ReturnType<typeof target>;
    above: ReturnType<typeof target>;
    air: ReturnType<typeof target>;
    lamps: ReturnType<typeof target>;
  } | null = null;
  /** The programs that differ from level to level. */
  let own: { scene: Program; open: Program; shade: Program } | null = null;
  const begin = () => {
    own ??= {
      scene: link(sceneVertex, sceneFragment(level, slopes)),
      open: link(fullVertex, openFragment(LEVELS[level].taps), ['pos']),
      shade: link(fullVertex, shadeFragment(LEVELS[level].taps), ['pos']),
    };
    return own;
  };
  const forget = () => {
    if (own) for (const p of Object.values(own)) gl.deleteProgram(p.program);
    own = null;
    if (!made) return;
    for (const t of Object.values(made)) t.free();
    made = null;
  };
  const make = () => {
    const l = LEVELS[level];
    const most = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const { scene, open, shade } = begin();
    gl.useProgram(scene.program);
    gl.uniform4fv(scene.at('grid'), tables.grid);
    gl.uniform4fv(scene.at('look'), tables.look);
    gl.uniform4fv(scene.at('feel'), tables.feel);
    const units = { tall: TALL, shade: SHADE, open: OPEN, pools: POOLS, noise: NOISE, sheet: SHEET };
    for (const [name, unit] of Object.entries(units)) gl.uniform1i(scene.at(name), unit);
    gl.useProgram(open.program);
    gl.uniform1i(open.at('tall'), ABOVE);
    gl.useProgram(shade.program);
    gl.uniform1i(shade.at('tall'), TALL);
    made = {
      tall: target(TALL, Math.min(l.map, most), gl.NEAREST, true),
      shade: target(SHADE, Math.min(l.shade, most), gl.LINEAR, false),
      above: target(ABOVE, l.open, gl.NEAREST, true),
      air: target(OPEN, l.open, gl.LINEAR, false),
      lamps: target(POOLS, Math.min(512, l.open), gl.LINEAR, false),
    };
    return made;
  };

  const bind = (b: Batch) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b.vertices);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.indices);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
    gl.vertexAttribPointer(1, 4, gl.BYTE, true, STRIDE, 12);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, STRIDE, 16);
    gl.vertexAttribPointer(3, 2, gl.UNSIGNED_SHORT, true, STRIDE, 20);
  };
  const solid = (b: Batch) => {
    if (!b.solid) return;
    bind(b);
    gl.drawElements(gl.TRIANGLES, b.solid, gl.UNSIGNED_INT, 0);
  };
  const attributes = (n: number) => {
    for (let i = 0; i < 4; i++)
      if (i < n) gl.enableVertexAttribArray(i);
      else gl.disableVertexAttribArray(i);
  };

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  // the map is a mirror image of the usual axes (y runs toward the viewer), so front faces turn the other way
  gl.frontFace(gl.CW);

  let scene: Pick<OfficeScene, 'pools' | 'bounds'> | undefined;
  let batch: Batch | undefined;
  let parts: Part[] = [];
  let actors: Batch | undefined;
  let lit: { x: number; y: number; size: number; dark: boolean } | null = null;

  /** Draws the heights of these shapes as the sun sees them, or (`above`) as seen from straight above. */
  const heights = (to: ReturnType<typeof target>, shapes: Batch, above = false) => {
    gl.disable(gl.CULL_FACE);
    gl.useProgram(cast.program);
    attributes(4);
    to.into();
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(cast.at('area'), lit!.x, lit!.y, 1 / lit!.size);
    gl.uniform2f(cast.at('slant'), above ? 0 : SLANT[0], above ? 0 : SLANT[1]);
    solid(shapes);
  };
  /** One pass over a whole map. */
  const whole = (to: ReturnType<typeof target>, p: Program, name: string) => {
    gl.disable(gl.DEPTH_TEST);
    to.into();
    gl.useProgram(p.program);
    attributes(1);
    gl.uniform1f(p.at(name), 1 / lit!.size);
    gl.bindBuffer(gl.ARRAY_BUFFER, square);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
  };
  /** Rectangles added to the map of lamp light: place, the point inside (-1 to 1), then light and shape. */
  const pour = (m: NonNullable<typeof made>, data: number[], people: boolean) => {
    m.lamps.into();
    gl.colorMask(!people, !people, !people, people);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (data.length) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(pool.program);
      attributes(2);
      gl.uniform3f(pool.at('area'), lit!.x, lit!.y, 1 / lit!.size);
      gl.bindBuffer(gl.ARRAY_BUFFER, spots);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / 8);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
    }
    gl.colorMask(true, true, true, true);
  };
  /** Everything about light that only changes with the house or the part of it in view. */
  const lights = (m: NonNullable<typeof made>, dark: boolean) => {
    const { open, shade } = begin();
    heights(m.tall, batch!);
    whole(m.shade, shade, 'unit');
    heights(m.above, batch!, true);
    whole(m.air, open, 'texel');
    const data: number[] = [];
    for (const p of scene!.pools) {
      if (p.dusk && !dark) continue;
      const k = p.power / 255;
      const rgb = [((p.color >> 16) & 255) * k, ((p.color >> 8) & 255) * k, (p.color & 255) * k, p.even ? 1 : 0];
      for (const corner of poolCorners(p)) data.push(...corner, ...rgb);
    }
    pour(m, data, false);
  };
  /** The shadows of people, and where on the floor to look for them. */
  const crowd = (m: NonNullable<typeof made>, people: Geometry) => {
    heights(m.tall, actors!);
    const data: number[] = [];
    for (const [x, y] of people.spots) {
      const x0 = x - 19,
        x1 = x + 19 + 32 * SLANT[0],
        y0 = y - 19 + 32 * SLANT[1],
        y1 = y + 19;
      for (const [px, py] of [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y0],
        [x1, y1],
        [x0, y1],
      ] as const)
        data.push(px, py, 0, 0, 0, 0, 0, 1);
    }
    pour(m, data, true);
  };

  const common = (p: Program, frame: OfficeFrame, mood: Mood, sink: Float32Array) => {
    gl.uniformMatrix4fv(p.at('vp'), false, frame.matrix);
    gl.uniform1fv(p.at('sink'), sink);
    gl.uniform3fv(p.at('eye'), frame.eye);
    // the rest stays until the house, the hour or the part of it in view changes
    if (p.told === lit) return;
    p.told = lit;
    const b = scene!.bounds;
    gl.uniform3f(p.at('area'), lit!.x, lit!.y, 1 / lit!.size);
    gl.uniform3fv(p.at('sunlight'), mood.sun);
    gl.uniform3fv(p.at('skylight'), mood.sky);
    gl.uniform3fv(p.at('bounce'), mood.ground);
    gl.uniform3fv(p.at('haze'), mood.haze);
    gl.uniform3fv(p.at('zenith'), mood.zenith);
    gl.uniform2f(p.at('power'), mood.lamps, mood.glow);
    gl.uniform4f(
      p.at('home'),
      (b.x0 + b.x1) / 2,
      (b.y0 + b.y1) / 2,
      1 / ((b.x1 - b.x0) * 0.62 + 190),
      1 / ((b.y1 - b.y0) * 0.62 + 190),
    );
  };

  return {
    get quality() {
      return level;
    },
    /** Change how much is drawn. The house must be built again after it (its shapes have fewer corners too). */
    set quality(q: Quality) {
      if (q !== level) forget();
      level = q;
      lit = null;
      begin();
    },
    /** False while the driver still compiles: painting now would hold up the page until it is done. */
    get ready(): boolean {
      return [cast, pool, glass, ...Object.values(begin())].every((p) => p.ready);
    },
    /** The name of the graphics card, for the first guess. */
    renderer(): string {
      if (!card) return 'software';
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    },
    build(next: OfficeScene) {
      // (the numbers live on the graphics card from here on; only what a frame asks for stays)
      scene = { pools: next.pools, bounds: next.bounds };
      batch = next.mesh.upload(gl, staticVertices, staticIndices, gl.STATIC_DRAW);
      parts = next.mesh.parts();
      lit = null;
      if (next.sheet) {
        gl.activeTexture(gl.TEXTURE0 + SHEET);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, next.sheet);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
    },
    /** `still`: the people are the same as in the last picture, only the camera moved. */
    paint(frame: OfficeFrame, people: Geometry, dark: boolean, sink: Float32Array, still = false) {
      if (!scene || !batch) return;
      const m = made ?? make();
      const { scene: painter } = begin();
      const mood = dark ? NIGHT : DAY;
      const area = lightArea(frame, scene.bounds);
      const moved = !lit || Math.hypot(lit.x - area.x, lit.y - area.y) > (area.whole ? 0.5 : area.size * 0.1);
      const again = !lit || moved || lit.size !== area.size || lit.dark !== dark;
      if (again) {
        lit = { x: Math.round(area.x), y: Math.round(area.y), size: area.size, dark };
        lights(m, dark);
      }
      const fresh = !still || !actors;
      if (fresh) actors = people.upload(gl, peopleVertices, peopleIndices, gl.DYNAMIC_DRAW);
      if (LEVELS[level].people && (fresh || again)) crowd(m, people);
      attributes(4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      // everything ends in haze, so the ground's far edge never shows
      const clear = mood.haze.map((c) => {
        const x = c * 1.15;
        return ((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)) ** (1 / 2.2);
      });
      gl.clearColor(clear[0]!, clear[1]!, clear[2]!, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.CULL_FACE);
      gl.useProgram(painter.program);
      common(painter, frame, mood, sink);
      gl.uniform1f(painter.at('pixel'), frame.pixel * (frame.height / canvas.height));
      solid(actors!);
      bind(batch);
      for (const [from, count] of inView(parts, frame.matrix))
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, from * 4);
      if (batch.clear + actors!.clear) {
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.useProgram(glass.program);
        common(glass, frame, mood, sink);
        for (const b of [batch, actors!])
          if (b.clear) {
            bind(b);
            gl.drawElements(gl.TRIANGLES, b.clear, gl.UNSIGNED_INT, b.solid * 4);
          }
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }
    },
    /** Wait until the GPU has finished what it was given. Only to time a frame: it holds up the page. */
    finish() {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    },
    dispose() {
      forget();
      for (const b of buffers) gl.deleteBuffer(b);
      for (const p of [cast, pool, glass]) gl.deleteProgram(p.program);
      gl.deleteTexture(grain);
      gl.deleteTexture(sheet);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}

export { Geometry };
