import { describe, expect, it } from 'vitest';
import { inView, lightArea, noisePixels, officeGL, poolCorners } from '../src/world/office-gl';
import { as, blend, Geometry, M, paint, SINK, STRIDE, shade } from '../src/world/office-mesh';
import { firstQuality } from '../src/world/office-quality';
import { checkMesh } from './office-check';

const grey = paint('#808080');
const rows = [null, [2, 6, 0x112233], [1, 7, 0x445566], [0, 8, 0x778899], [3, 5, 0xaabbcc]] as const;

/** One of every shape the office is made of. */
const SHAPES: Record<string, (m: Geometry) => void> = {
  box: (m) => m.box(1, 2, 3, 10, 8, 6, grey, 0.3),
  'rounded box': (m) => m.box(1, 2, 3, 10, 8, 6, grey, 0.3, 0.4),
  cushion: (m) => m.box(1, 2, 3, 10, 8, 6, grey, 0, 2.4),
  lathe: (m) => m.lathe(0, 0, 0, [2, 0, 3, 4, 0, 6], grey),
  'smooth lathe': (m) => m.lathe(0, 0, 0, [2, 0, 3, 4, 1, 6], grey, 12, 0.7, true),
  disc: (m) => m.disc(0, 0, 4, 3, grey),
  cylinder: (m) => m.cylinder(0, 0, 0, 3, 5, grey, 1),
  cone: (m) => m.cylinder(0, 0, 0, 3, 5, grey, 0),
  ball: (m) => m.ball(0, 0, 0, 3, 2, 4, grey, 0, -1, 1, 0.1, 3),
  bowl: (m) => m.ball(0, 0, 0, 3, 2, 4, grey, 0, -0.5, 0.5),
  limb: (m) => m.limb(0, 1, 2, 3, 2, 5, 1, 0.5, grey),
  'upright limb': (m) => m.limb(0, 0, 0, 0, 0, 5, 1, 0.5, grey, 6, false),
  leaves: (m) => m.leaves(0, 0, 0, 3, 3, 3, 1, 30, as(grey, M.leaf), 3),
  blade: (m) => m.blade(0, 0, 0, 1, 6, 4, 1, as(grey, M.leaf)),
  ring: (m) => m.ring(0, 0, 0, 5, 1, grey),
  flat: (m) => m.flat(0, 0, 0, 5, 1, grey),
  front: (m) => m.front(0, 0, 0, 5, 1, grey, { u: 0, v: 0, w: 1, h: 1 }),
  back: (m) => m.front(0, 0, 0, 5, 1, grey, undefined, true),
  wedge: (m) => m.wedge(0, 0, 0, 2, 0, 0, 2, grey),
  relief: (m) => m.relief(rows, 8, 5, 1, 0, 4, grey),
};

describe('the shapes of the 3D office', () => {
  for (const [name, draw] of Object.entries(SHAPES))
    it(`${name}: every triangle faces outward, on every level of detail`, () => {
      let before = Number.POSITIVE_INFINITY;
      for (const detail of [2, 1, 0] as const) {
        const m = new Geometry();
        m.detail = detail;
        draw(m.at(30, -20, 1, 0.8));
        checkMesh(m);
        expect(m.triangles).toBeGreaterThan(0);
        expect(m.triangles).toBeLessThanOrEqual(before);
        before = m.triangles;
      }
    });

  it('leaves out a box without a size, and a limb without a length', () => {
    const m = new Geometry();
    m.box(0, 0, 0, 0, 5, 5, grey);
    m.box(0, 0, 0, 5, 5, -1, grey);
    m.cylinder(0, 0, 0, 0, 5, grey);
    m.front(0, 0, 0, -2, 5, grey);
    m.flat(0, 0, 0, 5, 0, grey);
    m.pane(0, 0, 0, -1, 5, grey);
    m.limb(1, 1, 1, 1, 1, 1, 2, 2, grey);
    expect(m.count).toBe(0);
  });

  it('puts a kept shape down exactly where building it again would', () => {
    const build = (m: Geometry) => {
      m.box(1, 2, 0, 6, 3, 9, grey, 0.4, 0.5);
      m.ball(2, -3, 8, 2, 3, 1, as(grey, M.gloss));
      m.shadow(0, 0, 0.3, 4, 5);
    };
    const draft = new Geometry();
    build(draft);
    const kept = draft.shape();
    // the shape is a copy: the draft may go on
    draft.reset();
    draft.box(0, 0, 0, 99, 99, 99, grey);
    const placed = new Geometry(),
      again = new Geometry();
    for (const [x, y, angle] of [
      [40, -12, 0],
      [-7, 300, Math.PI / 2],
      [5, 6, 2.2],
    ] as const) {
      placed.append(kept, x, y, angle);
      build(again.at(x, y, 0, angle));
    }
    checkMesh(placed);
    expect(placed.count).toBe(again.count);
    expect([...placed.arrays.solid]).toEqual([...again.arrays.solid]);
    expect([...placed.arrays.clear]).toEqual([...again.arrays.clear]);
    let far = 0;
    placed.arrays.floats.forEach((v, i) => {
      if (i % 6 < 3) far = Math.max(far, Math.abs(v - again.arrays.floats[i]!));
    });
    expect(far).toBeLessThan(0.001);
    // colour, material and the wall it hangs on travel along; a normal may round the other way
    const [p, q] = [placed.arrays.bytes, again.arrays.bytes];
    const normals = (b: Uint8Array) => new Int8Array(b.buffer, b.byteOffset, b.byteLength);
    let bent = 0;
    for (let i = 0; i < p.length; i += STRIDE) {
      for (let k = 12; k < 15; k++) bent = Math.max(bent, Math.abs(normals(p)[i + k]! - normals(q)[i + k]!));
      expect([...p.subarray(i + 15, i + STRIDE)]).toEqual([...q.subarray(i + 15, i + STRIDE)]);
    }
    expect(bent).toBeLessThan(3);
  });

  it('moves within a place and comes back to it', () => {
    const m = new Geometry();
    m.at(10, 20, 5, Math.PI / 2).move(3, 0, 1, Math.PI / 2);
    m.box(0, 4, 0, 1, 1, 1, grey);
    m.back();
    m.box(0, 0, 0, 1, 1, 1, grey);
    const at = (i: number) => [0, 1, 2].map((k) => m.arrays.floats[i * 6 + k]!);
    const mid = (from: number) => {
      const sum = [0, 0, 0];
      for (let i = from; i < from + 20; i++) for (const k of [0, 1, 2]) sum[k] = sum[k]! + at(i)[k]! / 20;
      return sum;
    };
    // a quarter turn takes x to y; the second one within it takes y back to -y
    const [x, y, z] = mid(0);
    expect(x).toBeCloseTo(10);
    expect(y).toBeCloseTo(19);
    expect(z).toBeCloseTo(6.6);
    expect(mid(20)[0]).toBeCloseTo(10);
    expect(mid(20)[1]).toBeCloseTo(20);
  });

  it('keeps the box of every placed piece for the pointer, and grows without losing anything', () => {
    const m = new Geometry();
    for (let i = 0; i < 1200; i++) {
      m.piece(i);
      m.at(i * 20, 0).box(0, 0, 0, 10, 6, 4, grey, 0, 0.5);
    }
    checkMesh(m);
    expect(m.picks).toHaveLength(1200);
    const { id, min, max } = m.picks[700]!;
    expect(id).toBe(700);
    [14000 - 5, -3, 0].forEach((v, k) => void expect(min[k]).toBeCloseTo(v));
    [14000 + 5, 3, 4].forEach((v, k) => void expect(max[k]).toBeCloseTo(v));
    // what comes after the last piece belongs to the house, not to that piece
    m.pieceEnd();
    m.at().box(0, 5000, 0, 9000, 40, 60, grey);
    expect(m.picks[1199]!.max[1]).toBeCloseTo(3);
    m.reset();
    expect([m.count, m.triangles, m.picks.length, m.arrays.clear.length]).toEqual([0, 0, 0, 0]);
  });

  it('writes the wall a shape sinks with', () => {
    const m = new Geometry();
    m.on('w').front(0, 0, 0, 4, 4, grey);
    m.on('w', true).front(0, 0, 0, 4, 4, grey);
    m.on().front(0, 0, 0, 4, 4, grey);
    expect([0, 4, 8].map((i) => m.arrays.bytes[i * STRIDE + 15])).toEqual([SINK.w, SINK.w + 6, 0]);
    // and the pointer learns what a piece hangs on
    m.piece(1);
    m.on('n', true).front(0, 0, 0, 4, 4, grey);
    m.on();
    m.piece(2);
    m.front(0, 0, 0, 4, 4, grey);
    expect(m.picks.map((p) => p.wall)).toEqual([SINK.n + 6, undefined]);
  });
});

it('mixes paints without touching what they are made of', () => {
  const oak = paint('#804020', M.wood);
  expect(shade(oak, 0.5)).toBe(paint('#402010', M.wood));
  expect(shade(oak, 9)).toBe(paint('#ffffff', M.wood));
  expect(as(oak, M.metal)).toBe(paint('#804020', M.metal));
  expect(blend(oak, paint('#000000', M.gloss), 0.5)).toBe(paint('#402010', M.wood));
  expect(paint(0x12345678)).toBe(0x345678);
});

describe('what a frame draws', () => {
  it('leaves out the parts of the house that are out of view', () => {
    const m = new Geometry();
    for (const x of [0, 100, 5000]) {
      m.piece(x);
      for (let i = 0; i < 80; i++) m.box(x + (i % 10), i / 10, 0, 1, 1, 1, grey);
    }
    m.mark();
    const parts = m.parts();
    expect(parts).toHaveLength(3);
    expect(parts.reduce((n, p) => n + p.count, 0)).toBe(m.triangles * 3);
    expect(parts[1]!.min[0]).toBeCloseTo(99.5);
    expect(parts[1]!.max[0]).toBeCloseTo(109.5);
    // looking straight down: 1 / 200 of the map on each side of the middle
    const down = (x: number) => [1 / 200, 0, 0, 0, 0, -1 / 200, 0, 0, 0, 0, -1 / 500, 0, -x / 200, 0, 0, 1];
    const size = parts[0]!.count;
    // neighbours are drawn in one go
    expect(inView(parts, down(50))).toEqual([[0, size * 2]]);
    expect(inView(parts, down(5000))).toEqual([[size * 2, size]]);
    expect(inView(parts, down(-9000))).toEqual([]);
  });

  it('lights a small house as a whole, and a large one around the view in a few fixed sizes', () => {
    const small = { x0: 0, y0: 0, x1: 900, y1: 600 };
    expect(lightArea({ cx: 5, cy: 5, distance: 300 }, small)).toEqual({ x: 450, y: 300, size: 996, whole: true });
    const large = { x0: -2000, y0: 0, x1: 2000, y1: 900 };
    const near = lightArea({ cx: 5, cy: 7, distance: 300 }, large);
    expect(near).toEqual({ x: 5, y: 7, size: 1200, whole: false });
    expect(lightArea({ cx: 5, cy: 7, distance: 360 }, large).size).toBe(near.size);
    expect(lightArea({ cx: 5, cy: 7, distance: 700 }, large).size).toBeGreaterThan(near.size);
  });

  it('keeps the light of a lamp inside its room', () => {
    const lamp = { x: 10, y: 10, rx: 20, ry: 20, color: 0xffffff, power: 1 };
    const free = poolCorners(lamp);
    expect(free).toHaveLength(6);
    expect(free[0]).toEqual([-10, -10, -1, -1]);
    const cut = poolCorners({ ...lamp, room: { x0: 0, y0: 0, x1: 15, y1: 90 } });
    expect(Math.min(...cut.map((c) => c[0]))).toBe(0);
    expect(Math.max(...cut.map((c) => c[0]))).toBe(15);
    // the point inside the pool stays the same one
    for (const [x, y, u, v] of cut) expect([(x - 10) / 20, (y - 10) / 20]).toEqual([u, v]);
    expect(poolCorners({ ...lamp, room: { x0: 50, y0: 0, x1: 60, y1: 9 } })).toEqual([]);
  });

  it('makes the same seamless noise every time', () => {
    const a = noisePixels(64);
    expect(a).toEqual(noisePixels(64));
    const height = (x: number, y: number) => a[(((y + 64) % 64) * 64 + ((x + 64) % 64)) * 4]!;
    const steps = (from: number) => {
      let most = 0;
      for (let y = 0; y < 64; y++) most = Math.max(most, Math.abs(height(from, y) - height(from + 1, y)));
      return most;
    };
    // the step over the edge is no larger than the steps inside
    const inside = Math.max(...Array.from({ length: 62 }, (_, x) => steps(x)));
    expect(steps(63)).toBeLessThanOrEqual(inside * 1.5);
    const mean = a.filter((_, i) => i % 4 === 0).reduce((n, v) => n + v, 0) / 4096;
    expect(Math.abs(mean - 128)).toBeLessThan(24);
  });
});

/** A graphics card that only writes down what it is asked. */
function fakeCanvas(lacks: string[] = []) {
  const calls: string[] = [];
  const alive = { made: 0, gone: 0 };
  const gl = new Proxy(
    {},
    {
      get(_, name: string) {
        // the names of the constants stand for themselves
        if (/^[A-Z][A-Z0-9_]+$/.test(name)) return name;
        return (...args: unknown[]) => {
          calls.push(name === 'drawElements' || name === 'uniform1f' ? `${name} ${args[1]}` : name);
          if (name.startsWith('create') && name !== 'createShader') alive.made++;
          if (name.startsWith('delete') && name !== 'deleteShader' && args[0]) alive.gone++;
          if (name.startsWith('create')) return { name };
          if (name === 'getExtension') return lacks.includes(args[0] as string) ? null : { loseContext() {} };
          if (name === 'getProgramParameter') return true;
          if (name === 'checkFramebufferStatus') return 'FRAMEBUFFER_COMPLETE';
          if (name === 'getParameter') return args[0] === 'RENDERER' ? 'Fake GPU' : 4096;
          if (name === 'getUniformLocation') return args[1];
          return undefined;
        };
      },
    },
  );
  const wishes: WebGLContextAttributes[] = [];
  const canvas = {
    width: 300,
    height: 200,
    getContext(_: string, wish: WebGLContextAttributes) {
      wishes.push(wish);
      return lacks.includes('webgl') || (lacks.includes('card') && wish.failIfMajorPerformanceCaveat) ? null : gl;
    },
  };
  /** What was asked since the last look. */
  const since = () => calls.splice(0);
  return { canvas: canvas as unknown as HTMLCanvasElement, since, alive, wishes };
}

describe('drawing with a graphics card', () => {
  const frame = {
    cx: 0,
    cy: 0,
    width: 300,
    height: 200,
    distance: 400,
    pixel: 0.01,
    eye: [0, 100, 100],
    matrix: new Float32Array([1 / 200, 0, 0, 0, 0, -1 / 200, 0, 0, 0, 0, -1 / 500, 0, 0, 0, 0, 1]),
  } as unknown as Parameters<ReturnType<typeof officeGL>['paint']>[0];
  const sink = new Float32Array(13);
  const house = () => {
    const mesh = new Geometry();
    mesh.box(0, 0, 0, 40, 40, 10, grey);
    mesh.pane(0, 0, 0, 5, 5, as(grey, M.pane));
    const lamp = { x: 0, y: 0, rx: 50, ry: 50, color: 0xffeecc, power: 1 };
    return {
      mesh,
      pools: [lamp, { ...lamp, dusk: true }],
      bounds: { x0: -200, y0: -200, x1: 200, y1: 200 },
      sheet: null,
    };
  };
  const people = (x: number) => {
    const m = new Geometry();
    m.spots.push([x, 0]);
    m.box(x, 0, 0, 6, 6, 29, grey);
    return m;
  };
  const count = (calls: string[], name: string) => calls.filter((c) => c.startsWith(name)).length;

  it('works out the light once, the shadows of people when they move, and nothing but the picture when they do not', () => {
    const { canvas, since } = fakeCanvas();
    const gl = officeGL(canvas);
    since();
    gl.paint(frame, people(0), false, sink);
    // nothing to draw before there is a house
    expect(since()).toEqual([]);
    gl.build(house());
    since();
    gl.paint(frame, people(0), false, sink);
    const first = since();
    gl.paint(frame, people(4), false, sink);
    const moved = since();
    gl.paint(frame, people(4), false, sink, true);
    const still = since();
    // light maps and people, people only, the picture only
    expect(count(first, 'clear')).toBeGreaterThan(count(moved, 'clear'));
    expect(count(moved, 'clear')).toBeGreaterThan(count(still, 'clear'));
    expect(count(still, 'bufferData')).toBe(0);
    expect(count(still, 'drawElements')).toBe(3);
    // (the place of the camera, for what is solid and for the glass; not the colours of the light again)
    expect(count(still, 'uniform3fv')).toBe(2);
    // the evening switches the lamps on, so the light is worked out again
    gl.paint(frame, people(4), true, sink, true);
    const evening = since();
    expect(count(evening, 'clear')).toBe(count(first, 'clear'));
    expect(count(evening, 'uniform3fv')).toBe(count(first, 'uniform3fv'));
  });

  it('draws people without shadows of their own on the lightest level', () => {
    const { canvas, since } = fakeCanvas();
    const gl = officeGL(canvas);
    gl.quality = 0;
    expect(gl.quality).toBe(0);
    gl.build(house());
    gl.paint(frame, people(0), false, sink);
    since();
    gl.paint(frame, people(4), false, sink);
    expect(count(since(), 'bindFramebuffer')).toBe(1);
  });

  it('gives everything back when the view closes', () => {
    const { canvas, alive } = fakeCanvas();
    const gl = officeGL(canvas);
    expect(gl.ready).toBe(true);
    gl.build(house());
    gl.paint(frame, people(0), false, sink);
    gl.quality = 1;
    gl.paint(frame, people(0), false, sink);
    gl.finish();
    gl.dispose();
    expect(alive.made).toBeGreaterThan(20);
    expect(alive.gone).toBe(alive.made);
  });

  it('leaves smooth edges out where the browser says there is no graphics card', () => {
    const { canvas, wishes } = fakeCanvas(['card']);
    const gl = officeGL(canvas);
    expect(wishes.map((w) => w.antialias)).toEqual([true, false]);
    // a name the first guess knows as slow, whatever the browser calls it
    expect(firstQuality({ renderer: gl.renderer(), touch: false, cores: 16, memory: 32 })).toBe(0);
    const real = fakeCanvas();
    officeGL(real.canvas);
    expect(real.wishes).toHaveLength(1);
  });

  it('says what the card is called, and refuses a browser that cannot draw the office', () => {
    expect(officeGL(fakeCanvas(['WEBGL_debug_renderer_info']).canvas).renderer()).toBe('Fake GPU');
    expect(() => officeGL(fakeCanvas(['webgl']).canvas)).toThrow('WebGL unavailable');
    expect(() => officeGL(fakeCanvas(['OES_element_index_uint']).canvas)).toThrow('WebGL unavailable');
  });
});
