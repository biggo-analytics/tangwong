import { describe, expect, it } from 'vitest';
import {
  DECOR,
  DECOR_BY_ID,
  DECOR_CATS,
  decorFacing,
  decorHasTurns,
  decorNextView,
  decorSolid,
  decorUse,
  decorViews,
  searchDecor,
} from '../src/art/decor';

const faces = (id: string) => decorViews(DECOR_BY_ID.get(id)!).map((v) => `${v.face}${v.flip ? '*' : ''}`);

describe('turning placed pieces', () => {
  it('goes round all four ways when the pack drew them', () => {
    expect(faces('student-chair')).toEqual(['down', 'left', 'up', 'right']);
  });
  it('mirrors a side the pack drew only once and skips views it never drew', () => {
    expect(faces('floor-chair')).toEqual(['down', 'left', 'right']);
    expect(faces('office-chair')).toEqual(['down', 'up']);
  });
  it('turns pieces without views by mirroring', () => {
    expect(faces('palm')).toEqual(['down', 'down*']);
  });
  it('wraps around', () => {
    const d = DECOR_BY_ID.get('student-chair')!;
    expect(decorNextView(d, 3, false)).toMatchObject({ turn: 0, flip: false, face: 'down' });
  });
});

describe('the big catalog', () => {
  it('has unique ids the server accepts, and every category has a name', () => {
    expect(new Set(DECOR.map((d) => d.id)).size).toBe(DECOR.length);
    for (const d of DECOR) {
      expect(d.id).toMatch(/^[a-z0-9-]{1,40}$/);
      expect(DECOR_CATS[d.cat], d.id).toBeTruthy();
      expect(d.w * d.h, d.id).toBeGreaterThan(0);
    }
    expect(DECOR.length).toBeGreaterThan(1000);
  });
  it('finds pieces by Thai and English names and synonyms', () => {
    const ids = (q: string) => searchDecor(q).map((d) => d.id);
    expect(ids('เตียง')).toContain('bed-green');
    expect(ids('ที่นอน')).toContain('bed-green');
    expect(ids('bed')).toContain('bed-green');
    expect(ids('เปียโน')).toContain('piano-light');
    expect(ids('piano')).toContain('piano-light');
    expect(ids('ส้วม')).toContain('toilet-white');
    expect(ids('โซฟา')).toContain('sofa-dark');
    expect(searchDecor('เตียง', 'bedroom').every((d) => d.cat === 'bedroom')).toBe(true);
  });
  it('lets people sleep on beds and sit on chairs, facing the way the picture shows', () => {
    for (const id of [
      'notice-board',
      'blackboard',
      'rolling-board',
      'whiteboard-blank',
      'whiteboard-notes',
      'blank-board',
      'chart-board',
      'pie-board',
      'schedule-board-1',
      'schedule-board-2',
      'schedule-board-3',
    ])
      expect(decorUse(DECOR_BY_ID.get(id)!), id).toBe('board');
    expect(decorUse(DECOR_BY_ID.get('bed-green')!)).toBe('sleep');
    expect(decorUse(DECOR_BY_ID.get('bunk-sky')!)).toBe('sleep');
    expect(decorUse(DECOR_BY_ID.get('chair-black')!)).toBe('sit');
    expect(decorUse(DECOR_BY_ID.get('bedside-lamp-grey')!)).toBe('lamp');
    expect(decorUse(DECOR_BY_ID.get('donut-pink')!)).toBe('eat');
    const chair = DECOR_BY_ID.get('chair-black')!;
    expect(decorViews(chair).map((v) => v.face)).toEqual(['down', 'left', 'up', 'right']);
    expect(decorFacing(chair, 1, false)).toBe('left');
    expect(decorFacing(chair, 1, true)).toBe('right');
    // a side view drawn once: it turns by mirroring into the other side
    const side = DECOR_BY_ID.get('chair-side-red')!;
    expect(decorViews(side).map((v) => `${v.face}${v.flip ? '*' : ''}`)).toEqual(['left*', 'right']);
    expect(decorFacing(side, 0, false)).toBe('right');
    // a hospital chair with front and both sides
    expect(decorViews(DECOR_BY_ID.get('chair-hosp-yellow')!).map((v) => v.face)).toEqual(['down', 'left', 'right']);
    // one view only: no turn button
    expect(decorHasTurns(DECOR_BY_ID.get('bed-green')!)).toBe(false);
    expect(decorHasTurns(DECOR_BY_ID.get('sofa-dark-back')!)).toBe(false);
    expect(decorFacing(DECOR_BY_ID.get('sofa-dark-back')!, 0, false)).toBe('up');
  });
  it('blocks walking sensibly: rugs and wall pieces never, poles only at the foot', () => {
    expect(decorSolid(DECOR_BY_ID.get('rug-pink-long')!, 0, 50)).toBeNull();
    expect(decorSolid(DECOR_BY_ID.get('sign-open')!, 0, 50)).toBeNull();
    expect(decorSolid(DECOR_BY_ID.get('bed-green')!, 10, 50)).toEqual([10, 44, 36, 6]);
    const tree = DECOR_BY_ID.get('xmas-tree-gold')!;
    const [x, , w] = decorSolid(tree, 100, 200)!;
    expect(w).toBe(10);
    expect(x).toBeGreaterThan(100);
  });
});
