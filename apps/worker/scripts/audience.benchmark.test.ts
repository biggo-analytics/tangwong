import { SFU_MIN, type SfuMember } from '@tangwong/protocol';
import { it } from 'vitest';
import { planSfuScopes, sfuAnnouncements } from '../src/sfu';
import { canHear, planAudience, seesShare } from '../src/spatial';
import { wasm } from '../src/wasm';
import { compare, type Probe } from './compare';

// The baseline is the deployed TypeScript loop with one scalar Wasm call per
// peer. Both sides consume the complete decision sequence, excluding socket I/O.
function roster(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    p: {
      sid: i + 1,
      zone: i < 9 ? 'meet' : i % 4 === 0 ? 'rm2' : 'yard',
      call: i >= 9 && i % 5 !== 0,
      pair: i % 17 === 16 ? 1 : 0,
      grp: i % 23 === 22 ? 1 : 0,
      x: (i % 7) * 60,
      y: (i % 4) * 40,
    },
  }));
}

function audienceProbes(all: ReturnType<typeof roster>, pen: boolean) {
  const result = new Uint8Array(all.length);
  const scalar: Probe = (i) => {
    const source = all[i % all.length]!.p;
    let sum = 0;
    for (const { p } of all) {
      if (pen ? p.sid !== source.sid && seesShare(p, source) : p.sid === source.sid || canHear(p, source)) sum += p.sid;
    }
    return sum;
  };
  const batch: Probe = (i) => {
    const source = all[i % all.length]!.p;
    const plan = planAudience(source, all, result, pen ? source.sid : undefined);
    let sum = 0;
    for (let j = 0; j < all.length; j++) if (plan[j]) sum += all[j]!.p.sid;
    return sum;
  };
  return { scalar, batch };
}

function sfuProbes(all: ReturnType<typeof roster>) {
  const meetings = new Set(['meet', 'rm2']);
  const scalar: Probe = () => {
    const scopes = all.map(({ p }) => {
      const route = wasm.sfu_route(Number(!!(p.grp || p.pair)), Number(meetings.has(p.zone)), Number(p.call));
      return route === 1 ? p.zone : route === 2 ? 'call' : '';
    });
    const counts = new Map<string, number>();
    for (const scope of scopes) counts.set(scope, (counts.get(scope) ?? 0) + 1);
    let sum = 0;
    for (let j = 0; j < all.length; j++) {
      const scope = scopes[j]!;
      const next = scope && counts.get(scope)! >= SFU_MIN ? scope : '';
      sum += next.length * all[j]!.p.sid;
    }
    return sum;
  };
  const batch: Probe = () => {
    const scopes = planSfuScopes(all, meetings);
    let sum = 0;
    for (let j = 0; j < all.length; j++) sum += scopes[j]!.length * all[j]!.p.sid;
    return sum;
  };
  return { scalar, batch };
}

it('compares scalar and batched Wasm decisions through the Worker adapters', () => {
  for (const count of [10, 20, 30, 50]) {
    const peers = roster(count);
    const rounds = Math.floor(200000 / count);
    for (const pen of [false, true]) {
      const { scalar, batch } = audienceProbes(peers, pen);
      compare(`${pen ? 'pen' : 'near chat'} scalar vs batch, ${count} peers`, rounds, scalar, batch);
    }
    const { scalar, batch } = sfuProbes(peers);
    compare(`SFU scalar vs batch, ${count} peers`, rounds, scalar, batch);
  }
});

// Compare grouping alone. Both sides already have the same one-time roster
// snapshot. This excludes savings from avoiding extra attachment reads.
for (const [size, removed] of [
  [20, 0],
  [30, 0],
  [50, 0],
  [50, 1],
  [50, 3],
  [50, 5],
] as const) {
  it(`compares ready/joining announcements at ${size} participants and ${removed} closed rooms`, () => {
    const scopes = Array.from({ length: size / 10 }, (_, i) => `rm${i}`);
    const changed = new Set([...scopes, ...Array.from({ length: removed }, (_, i) => `gone${i}`)]);
    const rows = Array.from({ length: size }, (_, i) => ({
      p: {
        sid: i + 1,
        sfu: {
          scope: scopes[i % scopes.length]!,
          ready: i % 7 !== 1,
          epoch: i + 1,
          rev: i + 2,
          kinds: ['mic' as const],
          trackRevs: { mic: i + 2 },
        },
      },
    }));
    const reference = () => {
      const groups = [];
      for (const scope of changed) {
        const recipients = rows.filter(({ p }) => p.sfu.scope === scope);
        const members: SfuMember[] = [],
          joining: number[] = [];
        for (const { p } of recipients) {
          const s = p.sfu;
          if (s.ready) members.push({ sid: p.sid, rev: s.rev, kinds: s.kinds, trackRevs: s.trackRevs });
          else joining.push(p.sid);
        }
        if (recipients.length) groups.push({ scope, recipients, members, joining });
      }
      return groups;
    };
    const total = (groups: ReturnType<typeof reference>) =>
      groups.reduce(
        (sum, g, i) =>
          sum + (i + 1) * (g.recipients[0]!.p.sid + g.members.length + g.joining.length + (g.members[0]?.rev ?? 0)),
        0,
      );
    compare(
      `SFU announcements ${size}, ${changed.size} scopes`,
      Math.floor(100000 / size),
      () => total(reference()),
      () => total(sfuAnnouncements(rows, changed)),
    );
  });
}
