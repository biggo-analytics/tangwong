import { readFileSync } from 'node:fs';
import { chromium, devices } from '@playwright/test';
import { transformWithOxc } from 'vite';

const js = async (path) => {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8');
  const { code } = await transformWithOxc(source, 'doors.ts');
  return 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
};
const fixtures = {
  original: await js('./reference-door.txt'),
  next: await js('../src/world/auto-door.ts'),
  binary: readFileSync('/tmp/door.wasm').toString('base64'),
};
async function measure({ original, next, binary }) {
  const { stepDoors: old } = await import(original);
  const { stepDoors: optimized, widthOf } = await import(next);
  const { instance } = await WebAssembly.instantiate(Uint8Array.from(atob(binary), (c) => c.charCodeAt(0)));
  const w = instance.exports;
  const buf = new Float64Array(w.memory.buffer, w.ptr(), 8192);
  const masks = new Float64Array(3 * 1024);
  function rust(doors, actors, ms, rules) {
    const n = actors.length, count = doors.length;
    if (n > 64 || count > 1024) return optimized(doors, actors, ms, rules);
    let p = 0;
    for (const a of actors) {
      buf[p++] = a.x;
      buf[p++] = a.y;
    }
    for (const d of doors) {
      buf[p++] = d.px;
      buf[p++] = d.top;
      buf[p++] = widthOf(d);
    }
    if (w.doors(n, count) !== count) throw Error('bad mask length');
    masks.set(buf.subarray(p, p + 3 * count));
    let i = 0;
    for (const d of doors) {
      const locked = rules.locked(d.room);
      const shared = d.also?.some((room) => rules.locked(room));
      let nearOk = false;
      for (let k = 0; k < 2 && !nearOk; k++) {
        for (let bits = masks[i + k] | 0; bits; bits &= bits - 1) {
          const a = actors[k * 32 + 31 - Math.clz32(bits & -bits)];
          if (locked && !rules.may(d.room, a)) continue;
          if (shared && d.also.some((room) => rules.locked(room) && !rules.may(room, a))) continue;
          nearOk = true;
          break;
        }
      }
      d.empty = nearOk ? 0 : d.empty + ms;
      let want = nearOk || (!locked && !shared && d.empty < 500) ? 7 : 0;
      if (d.f > 0 && !want && masks[i + 2]) want = d.f;
      d.f = d.f < want ? Math.min(want, d.f + ms / 60) : Math.max(want, d.f - ms / 60);
      i += 3;
    }
  }

  const methods = [old, optimized, rust];
  const results = [];
  for (const [count, people, mode] of [[1,1,0],[8,10,0],[40,50,0],[80,50,0],[80,50,1],[80,50,2],[80,64,0]]) {
    const rooms = Array.from({ length: Math.max(2, count / 2) }, (_, id) => ({id, locked: id % 3 === 0}));
    const rules = {
      locked(room) { return rooms.find((r) => r.id === room).locked; },
      may(room, a) { return a.sid % 3 === room % 3; },
    };
    const layout = Array.from({ length: count }, (_, i) => ({
      room: i % rooms.length, side: i % 2 ? 's' : 'w', also: i % 5 ? undefined : [(i+1) % rooms.length],
      px: i % 10 * 96 - 32, top: Math.floor(i / 10) * 96, empty: i % 2 ? 499 : 500, f: i % 3 ? 6 : 0,
    }));
    const actors = Array.from({ length: people }, (_, sid) => ({
      sid, x: mode === 1 ? -500 : mode === 2 ? -20 : (sid * 147) % 960 - 32, y: mode === 2 ? 11 : (sid * 93) % 768,
    }));
    const scenes = methods.map(() => structuredClone(layout));
    for(let i = 0; i < 192; i++) {
      const a = actors[i % people], d = layout[i % count];
      a.x = d.px + [-16,-16.001,0,16,32,48,48.001,32.001][i % 8];
      a.y = d.top + [-32,-32.001,-18,38,38.001,64,64.001,0][(i >> 3) % 8];
      if (!(i % 13)) rooms[i % rooms.length].locked = !rooms[i % rooms.length].locked;
      methods.forEach((m,k) => m(scenes[k], actors, [0,1,16.3,59,60,500,721][i%7], rules));
      if (scenes.some((doors) => doors.some((e,j) => e.f !== scenes[0][j].f || e.empty !== scenes[0][j].empty))) throw Error('door parity ' + i);
    }
    actors.forEach((a, sid) => {
      a.x = mode === 1 ? -500 : mode === 2 ? -20 : (sid * 147) % 960 - 32;
      a.y = mode === 2 ? 11 : (sid * 93) % 768;
    });
    const times = methods.map(() => []);
    const loops = Math.max(1200, Math.floor(110000 / count));
    for(let round=0; round < 10; round++) {
      for(let order=0; order<3; order++) {
        const k = (order + round) % 3, m = methods[k], doors = scenes[k];
        const start = performance.now();
        for(let i=0; i<loops; i++) {
          actors[0].x = (i % 160) - 48.25;
          m(doors, actors, 16, rules);
        }
        const time = 1000 * (performance.now()-start) / loops;
        if(round >= 3) times[k].push(time);
      }
    }
    const [ref, ts, wasm] = times.map(t => +t.sort((a,b)=>a-b)[3].toFixed(3));
    results.push({doors:count,people,mode,ref,ts,wasm});
  }
  return results;
}
const browser = await chromium.launch({ channel:'chrome' });
try {
  const page = await browser.newPage(devices['Pixel 7']);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setCPUThrottlingRate', {rate:4});
  console.log('Door tick microseconds, median of 7 paired rounds after 3 warmups. Mode 0 mixed, 1 far, 2 crowd.');
  console.table(await page.evaluate(measure, fixtures));
} finally {
  await browser.close();
}
