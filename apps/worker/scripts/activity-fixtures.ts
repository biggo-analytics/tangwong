import { type DeskPiece, initialOffice, type Vote } from '@tangwong/protocol';

const base = { uid: 'p0', name: 'group', id: 11, title: 'stage', at: 1, closeAt: 999 };
export function activityVotes(n = 60, m = 128) {
  const ask: Extract<Vote, { type: 'ask' }> = {
    ...base,
    type: 'ask',
    next: 100,
    questions: Array.from({ length: n }, (_, i) => ({
      id: 2 ** 40 + n - i,
      uid: `p${i}`,
      text: `question ${i}`,
      at: i,
      likes: Array.from({ length: 5 + ((i * 19) % 30) }, (_, j) => `p${(j + i) % 90}`),
    })),
  };
  const signup: Extract<Vote, { type: 'signup' }> = {
    ...base,
    id: 12,
    type: 'signup',
    entries: Array.from({ length: m }, (_, i) => ({ name: 'member', at: i, note: 'note', uid: `p${i}` })),
  };
  return [ask, signup] as const;
}

export function activities(n = 60) {
  const state = initialOffice();
  state.bookings = Array.from({ length: n }, (_, i) => ({
    ...base,
    id: i + 1,
    zone: 'meet',
    attendees: ['p0'],
    start: 1,
    end: 100 + i,
  }));
  state.help = Array.from({ length: 100 }, (_, i) => ({ name: 'host', uid: `p${i}`, text: 'help', until: 100 + i }));
  state.stages = Array.from({ length: 4 }, (_, i) => ({
    ...base,
    id: i + 1,
    zone: `rm${i}`,
    until: 100 + i,
    questions: [{ name: 'host', uid: 'p1', id: i + 1, text: `only room ${i}` }],
  }));
  return state;
}

export function furniture(count: number) {
  const rows: (DeskPiece & { id: number })[] = [];
  for (let i = 0; i < count; i++) {
    const x = (i % 20) * 75 - 700;
    const y = Math.floor(i / 20) * 90 + 250;
    const id = 2 ** 40 + 4 * i;
    rows.push(
      { id, item: 'office-chair', x, y },
      { id: id + 1, item: 'desk-plain', x, y: y + 21, w: i % 3 ? 40 : 32 },
      { id: id + 2, item: 'cactus-flower', x: x + 1, y: y + 8 },
      { id: id + 3, item: 'pencil-cup', x: x + 20, y: y + 8, desk: id },
    );
  }
  return rows;
}
