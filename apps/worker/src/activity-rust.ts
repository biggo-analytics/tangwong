import {
  type OfficeState,
  type OfficeView,
  officePhase,
  type SpaceServerMsg,
  type VoteIndex,
  viewOffice,
} from '@tangwong/protocol';
import { bytes, scratchView, wasm } from './wasm';

type Peer = { p: { uid: string } };

/** Avoid building indexes for sparse meetings. Offline likes still affect the order. */
export function voteIndex(peers: readonly Peer[]): VoteIndex {
  let audience: Map<string, number> | undefined;
  return (vote) => {
    const ask = vote.type === 'ask';
    const n = ask ? vote.questions.length : vote.entries.length;
    if (peers.length < (ask ? 8 : 12) || peers.length > 50 || n < (ask ? 8 : 32) || n > (ask ? 60 : 128)) return;
    if (!audience) {
      audience = new Map();
      for (const { p } of peers) if (!audience.has(p.uid)) audience.set(p.uid, audience.size);
    }
    const people = audience;
    const view = scratchView();
    let pos = 0;
    const size = ask ? n * (people.size + 1) : people.size;
    try {
      if (ask) {
        for (const q of vote.questions) {
          if (!Number.isSafeInteger(q.id) || q.id < 1 || pos + 11 + q.likes.length > view.byteLength) return;
          view.setUint8(pos++, people.get(q.uid) ?? 255);
          view.setFloat64(pos, q.id, true);
          view.setUint16(pos + 8, q.likes.length, true);
          pos += 10;
          for (const uid of q.likes) view.setUint8(pos++, people.get(uid) ?? 255);
        }
      } else {
        for (const e of vote.entries) view.setUint8(pos++, people.get(e.uid) ?? 255);
      }
      if (wasm.activity_votes(people.size, n, Number(ask), pos) !== size) return;
      const out = bytes().slice(0, size);
      return {
        order: ask ? Array.from(out.subarray(0, n)) : [],
        flags(uid: string) {
          const i = people.get(uid);
          if (i === undefined) return;
          if (!ask) return out.subarray(i, i + 1);
          const start = n + i * n;
          return out.subarray(start, start + n);
        },
      };
    } finally {
      bytes().fill(0, 0, Math.max(pos, size));
    }
  };
}

/** Filter once, then gate question text by the server's current zone. A cache belongs to one broadcast only. */
function officeViews(state: OfficeState, now: number, peers: number) {
  const { bookings, help, stages, timer } = state;
  const n = bookings.length + help.length + stages.length;
  if (peers < 2 || n < 16 || bookings.length > 60 || help.length > 100 || stages.length > 4) {
    return (zone: string) => viewOffice(state, '', now, zone);
  }
  const data = scratchView();
  let pos = 0;
  for (const b of bookings) data.setFloat64(pos++ * 8, b.end, true);
  for (const h of help) data.setFloat64(pos++ * 8, h.until, true);
  for (const s of stages) data.setFloat64(pos++ * 8, s.until, true);
  const count = wasm.activity_active(n, now);
  const active: OfficeView = { timer: officePhase(timer, now) ? timer : null, bookings: [], help: [], stages: [] };
  const order = bytes();
  for (let i = 0; i < count; i++) {
    const j = order[i]!;
    if (j < bookings.length) active.bookings.push(bookings[j]!);
    else if (j < bookings.length + help.length) active.help.push(help[j - bookings.length]!);
    else active.stages.push(stages[j - bookings.length - help.length]!);
  }
  return (zone: string) => ({
    ...active,
    stages: active.stages.map((s) => (s.zone === zone ? s : { ...s, questions: [] })),
  });
}

/** At most one serialization per active stage and one for all other rooms. */
export function officeFrames(state: OfficeState, now: number, peers: number) {
  const project = officeViews(state, now, peers);
  const frames = new Map<string | undefined, string>();
  return (zone: string) => {
    const key = state.stages.some((s) => s.zone === zone && s.until > now) ? zone : undefined;
    let frame = frames.get(key);
    if (!frame) {
      frame = JSON.stringify({ v: 1, t: 'office.view', view: project(zone) } satisfies SpaceServerMsg);
      frames.set(key, frame);
    }
    return frame;
  };
}
