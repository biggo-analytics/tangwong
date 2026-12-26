import type { OfficeFrame, PickBox } from './office-camera';
import type { OfficeDraw } from './office-model';

type Point = [number, number, number];

// Flat-shaded triangles. One buffer per batch keeps drawing cost independent of the number of
// separate objects. Contact ellipses have a negative red channel and local coordinates in gb.
export class Geometry implements OfficeDraw {
  private data = new Float32Array(8192);
  private n = 0;
  private contacts: number[] = [];

  readonly picks: PickBox[] = [];

  piece(id: number) {
    this.picks.push({ id, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
  }

  reset() {
    this.picks.length = 0;
    this.n = 0;
    this.contacts.length = 0;
  }

  private grow(required: number) {
    const next = new Float32Array(Math.max(this.data.length * 2, required));
    next.set(this.data);
    this.data = next;
  }

  /** Copy a stationary avatar into this frame's dynamic batch without changing draw order. */
  appendAvatar(other: Geometry) {
    if (this.n + other.n > this.data.length) this.grow(this.n + other.n);
    this.data.set(other.data.subarray(0, other.n), this.n);
    this.n += other.n;
    for (const v of other.contacts) this.contacts.push(v);
  }

  private vertex(p: Point, rgb: number, k: number) {
    if (this.n + 6 > this.data.length) this.grow(this.n + 6);
    this.data[this.n++] = p[0];
    this.data[this.n++] = p[1];
    this.data[this.n++] = p[2];
    this.data[this.n++] = (rgb >> 16) * k;
    this.data[this.n++] = ((rgb >> 8) & 255) * k;
    this.data[this.n++] = (rgb & 255) * k;
  }

  private face(a: Point, b: Point, c: Point, d: Point | null, rgb: number, light: number) {
    const k = light / 255;
    this.vertex(a, rgb, k);
    this.vertex(b, rgb, k);
    this.vertex(c, rgb, k);
    if (d) {
      this.vertex(c, rgb, k);
      this.vertex(d, rgb, k);
      this.vertex(a, rgb, k);
    }
  }

  private pillar(x: number, y: number, z: number, h: number, rgb: number, base: Point[], top: Point[]) {
    const box = this.picks.at(-1);
    if (box) {
      for (const p of [...base, ...top]) {
        for (const i of [0, 1, 2] as const) {
          box.min[i] = Math.min(box.min[i], p[i]);
          box.max[i] = Math.max(box.max[i], p[i]);
        }
      }
    }
    for (let i = 0; i < base.length; i++) {
      const j = (i + 1) % base.length;
      const a = base[i]!;
      const b = base[j]!;
      const u = top[i]!;
      const v = top[j]!;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const light = 0.81 + (0.14 * (dy * -0.85 + dx * 0.53)) / Math.hypot(dx, dy);
      this.face(a, b, v, u, rgb, light);
      if (base.length !== 4) this.face(u, v, [x, y, z + h], null, rgb, 1.04);
    }
    if (base.length === 4) this.face(top[0]!, top[1]!, top[2]!, top[3]!, rgb, 1.04);
    // The bottoms of shelves and overhanging tabletops are visible from shallow angles.
    if (z > 1 && base.length === 4) this.face(base[0]!, base[1]!, base[2]!, base[3]!, rgb, 0.62);
  }

  box(x: number, y: number, z: number, w: number, d: number, h: number, color: string, angle = 0) {
    if (w <= 0 || d <= 0 || h <= 0) return;
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const corner = (i: number, j: number): Point => [
      x + (i * w * c - j * d * s) / 2,
      y + (j * d * c + i * w * s) / 2,
      z,
    ];
    const base = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    this.pillar(
      x,
      y,
      z,
      h,
      Number.parseInt(color.slice(1), 16),
      base,
      base.map(([a, b]) => [a, b, z + h]),
    );
  }

  cylinder(x: number, y: number, z: number, r: number, h: number, color: string, topRadius = r, sides = 12) {
    if (r <= 0 || h <= 0) return;
    const base: Point[] = [],
      top: Point[] = [];
    for (let i = 0; i < sides; i++) {
      const angle = (i * 2 * Math.PI) / sides;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      base.push([x + c * r, y + s * r, z]);
      top.push([x + c * topRadius, y + s * topRadius, z + h]);
    }
    this.pillar(x, y, z, h, Number.parseInt(color.slice(1), 16), base, top);
  }

  shadow(x: number, y: number, z: number, rx: number, ry: number) {
    const point = (i: number, j: number) => this.contacts.push(x + i * rx, y + j * ry, z, -1, i, j);
    point(-1, -1);
    point(1, -1);
    point(1, 1);
    point(1, 1);
    point(-1, 1);
    point(-1, -1);
  }

  upload(gl: WebGLRenderingContext, buffer: WebGLBuffer, usage: number) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const bytes = this.n * 4;
    gl.bufferData(gl.ARRAY_BUFFER, bytes + this.contacts.length * 4, usage);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.n));
    if (this.contacts.length) gl.bufferSubData(gl.ARRAY_BUFFER, bytes, new Float32Array(this.contacts));
    return { buffer, solid: this.n / 6, shadow: this.contacts.length / 6 };
  }
}

const vertex = `
attribute vec3 pos, tint;
uniform mat4 vp;
uniform vec2 center;
uniform bool casting;
varying vec3 color, light;
void main() {
  color = tint;
  vec2 uv = (pos.xy + pos.z * vec2(.54,.32) - center) / 1152.;
  light = vec3(uv + .5, (pos.z + 16.)/160.);
  if (casting) gl_Position = vec4(uv * 2., 1. - 2.*light.z, 1.);
  else gl_Position = vp * vec4(pos, 1.);
}`;

const fragment = `
precision highp float;
varying vec3 color, light;
uniform bool casting, night;
uniform sampler2D heights;
float shade(vec2 offset) {
  return smoothstep(.005,.014,texture2D(heights,light.xy + offset * .00035).r - light.z);
}
void main() {
  if (casting) {
    gl_FragColor = vec4(light.z,0.,0.,1.);
  } else if (color.r < 0.) {
    gl_FragColor = vec4(.13,.11,.20, .32 * (1.-smoothstep(.0,1.,dot(color.gb,color.gb))));
  } else {
    vec2 edge=abs(light.xy-.5);
    float fade = 1.-smoothstep(.42,.5,max(edge.x,edge.y));
    float shadow = (shade(vec2(-1.,-1.)) + shade(vec2(1.,1.)) + shade(vec2(-1.,1.)) + shade(vec2(1.,-1.))) * .25 * fade;
    vec3 tint = color * mix(vec3(1.), vec3(.72,.76,.84), shadow);
    if (night) tint = mix(tint*vec3(.49,.56,.76),tint, smoothstep(.70,.99,color.r)*.65);
    gl_FragColor = vec4(tint,1.);
  }
}`;

type Batch = ReturnType<Geometry['upload']>;

/** A cached directional shadow map for the architecture. Moving avatars have their own contact shadows. */
export function officeGL(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'low-power' });
  if (!gl) throw new Error('WebGL unavailable');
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
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Office shader unavailable');
  gl.useProgram(program);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const vp = uniform('vp'),
    center = uniform('center'),
    casting = uniform('casting'),
    night = uniform('night');
  const pos = gl.getAttribLocation(program, 'pos'),
    tint = gl.getAttribLocation(program, 'tint');
  gl.enableVertexAttribArray(pos);
  gl.enableVertexAttribArray(tint);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  const staticBuffer = gl.createBuffer()!,
    dynamicBuffer = gl.createBuffer()!;
  const heights = gl.createTexture();
  const target = gl.createFramebuffer();
  const depth = gl.createRenderbuffer();
  const size = Math.min(1536, gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  gl.bindTexture(gl.TEXTURE_2D, heights);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, heights, 0);
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, size, size);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
    throw new Error('Shadow buffer unavailable');
  const draw = (batch: Batch, contacts = false) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
    gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(tint, 3, gl.FLOAT, false, 24, 12);
    gl.drawArrays(gl.TRIANGLES, contacts ? batch.solid : 0, contacts ? batch.shadow : batch.solid);
  };
  let scene: Batch;
  let sx = Infinity,
    sy = Infinity;
  return {
    build(geometry: Geometry) {
      scene = geometry.upload(gl, staticBuffer, gl.STATIC_DRAW);
      sx = Infinity;
    },
    paint(frame: OfficeFrame, people: Geometry, dark: boolean) {
      if (Math.hypot(sx - frame.cx, sy - frame.cy) > 140) {
        sx = Math.round(frame.cx);
        sy = Math.round(frame.cy);
        gl.uniform2f(center, sx, sy);
        gl.uniform1i(casting, 1);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.viewport(0, 0, size, size);
        gl.clearColor(0, 0, 0, 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        draw(scene);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, heights);
        gl.uniform1i(casting, 0);
      }
      const actors = people.upload(gl, dynamicBuffer, gl.DYNAMIC_DRAW);
      gl.uniformMatrix4fv(vp, false, frame.matrix);
      gl.uniform1i(night, Number(dark));
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (dark) gl.clearColor(0.13, 0.19, 0.29, 1);
      else gl.clearColor(0.73, 0.84, 0.86, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      draw(scene);
      draw(actors);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      draw(scene, true);
      draw(actors, true);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },
    dispose() {
      gl.deleteBuffer(dynamicBuffer);
      gl.deleteBuffer(staticBuffer);
      gl.deleteTexture(heights);
      gl.deleteFramebuffer(target);
      gl.deleteRenderbuffer(depth);
      gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
