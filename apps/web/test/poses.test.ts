import { POSES } from '@tangwong/protocol';
import { describe, expect, it } from 'vitest';
import {
  CARRY_HOLD,
  carryMode,
  outroMs,
  POSE_DEFS,
  poseFrame,
  poseOutro,
  seatDone,
  seatPhase,
  seatPhoneFrame,
  seatView,
  sleepLayout,
} from '../src/art/poses';
import { displayPose, wirePose } from '../src/world/pose-track';

describe('pose frames', () => {
  it('keeps the wire pose safe for old clients and restores the sip and grab animations on new ones', () => {
    const sip = wirePose('sip');
    expect(sip).toEqual({ pose: '', sipping: true, grabbing: false });
    const grab = wirePose('grab');
    expect(grab).toEqual({ pose: '', sipping: false, grabbing: true });
    expect(displayPose(grab)).toBe('grab');
    expect(displayPose(sip)).toBe('sip');
    expect(displayPose({ pose: 'phone' })).toBe('phone');
    expect(wirePose('phone')).toEqual({ pose: 'phone', sipping: false, grabbing: false });
    expect(displayPose(wirePose(''))).toBe('');
  });
  it('reaches out toward an appliance while facing up before picking up the item', () => {
    expect(poseFrame('grab', 'up', 0)).toEqual({ row: 14, col: 7 });
    expect(POSE_DEFS.grab.auto).toBe(true);
  });
  it('has a row, frames and a loop for every pose the protocol knows', () => {
    for (const k of POSES) {
      const d = POSE_DEFS[k];
      expect(d.loop.length).toBeGreaterThan(0);
      for (const i of d.loop) expect(i).toBeLessThan(d.per);
      for (const i of d.intro) expect(i).toBeLessThan(d.farm?.intro?.per ?? d.per);
      for (const i of d.outro) expect(i).toBeLessThan(d.farm?.outro?.per ?? d.per);
    }
  });
  it("the farming poses play rows of the person's own sheet (pick up 9, idle 1) with a tool in the hand", () => {
    expect(poseFrame('harvest', 'down', 0)).toEqual({ row: 9, col: 36, farm: {} });
    expect(poseFrame('dig', 'right', 0).farm?.tool).toBe('shovel');
  });
  it('watering, digging and chopping play the hand-sized tool layer over the idle frames of the way the person faces', () => {
    // the idle row has six frames a direction (right, up, left, down); the layer has 14, 9 and 10, so the idle frames repeat
    expect(poseFrame('water', 'left', 0)).toEqual({
      row: 1,
      col: 12,
      farm: { tool: 'can', layer: { row: 2, idx: 28 } },
    });
    expect(poseFrame('dig', 'down', 7 * 150)).toEqual({
      row: 1,
      col: 18 + 1,
      farm: { tool: 'shovel', layer: { row: 0, idx: 27 + 7 } },
    });
    expect(poseFrame('chop', 'up', 0)).toEqual({ row: 1, col: 6, farm: { tool: 'axe', layer: { row: 1, idx: 10 } } });
    for (const k of ['water', 'dig', 'chop'] as const) {
      const d = POSE_DEFS[k];
      expect(d.row).toBe(1);
      expect(d.layer!.per).toBe(d.per);
      expect(d.loop).toHaveLength(d.per); // every frame of the layer is played
      expect(d.swing).toBeUndefined(); // the tool is drawn in the pack's own frames, never turned about the hand
    }
  });
  it('fishing swings the rod out (hit row), then waits with it in the hand (idle row)', () => {
    const d = POSE_DEFS.fish;
    expect(poseFrame('fish', 'right', 0)).toEqual({ row: 13, col: 0, farm: { tool: 'rod', rot: -60 } });
    expect(poseFrame('fish', 'down', 0).col).toBe(18);
    const after = poseFrame('fish', 'down', d.intro.length * d.ms);
    expect(after).toEqual({ row: 1, col: 18, farm: { tool: 'rod' } });
  });
  it('sip plays the phone frames with no phone, for the food or drink held at the mouth', () => {
    expect(poseFrame('sip', 'down', 0)).toEqual({ row: 6, col: 0 });
    expect(POSE_DEFS.sip.sip).toBe(true);
  });
  it('phone: takes out (0-2), loops (3-8) and puts away (9-11), facing the camera, with the phone on top', () => {
    expect(poseFrame('phone', 'left', 0)).toEqual({ row: 6, col: 0, overlay: 'phone' });
    expect(poseFrame('phone', 'left', 3 * 150).col).toBe(3);
    expect(poseFrame('phone', 'down', 3 * 150 + 6 * 150).col).toBe(3); // the loop wraps
    expect(poseOutro('phone', 'down', 0)).toEqual({ row: 6, col: 9, overlay: 'phone' });
    expect(poseOutro('phone', 'down', outroMs('phone'))).toBeNull();
  });
  it('a four-direction pose reads the strip of the way the person faces (right, up, left, down)', () => {
    expect(poseFrame('carry', 'right', 0).col).toBe(0);
    expect(poseFrame('carry', 'up', 0).col).toBe(14);
    expect(poseFrame('carry', 'left', 0).col).toBe(28);
    expect(poseFrame('carry', 'down', 0).col).toBe(42);
    expect(CARRY_HOLD).toBeGreaterThanOrEqual(POSE_DEFS.carry.loop[0]!);
    expect(CARRY_HOLD).toBeLessThanOrEqual(POSE_DEFS.carry.loop.at(-1)!);
  });
  it('an action (pick up, gift) plays once and rests on its last frame before it plays again', () => {
    const d = POSE_DEFS.pickup;
    const play = d.loop.length * d.ms;
    expect(poseFrame('pickup', 'down', play + 100).col).toBe(36 + 11);
    expect(poseFrame('pickup', 'down', play + d.restMs! + 1).col).toBe(36);
  });
  it('sleep is one strip of six frames that loops', () => {
    expect(poseFrame('sleep', 'right', 0)).toEqual({ row: 3, col: 0 });
    expect(poseFrame('sleep', 'right', 6 * 420).col).toBe(0);
  });
});

describe('seated phone and book', () => {
  it('the phone comes out in 3 steps, loops, and is put away after the loop time', () => {
    expect(seatPhase('phone', 0)).toEqual({ stage: 'intro', i: 0 });
    expect(seatPhase('phone', 3 * 150)).toEqual({ stage: 'loop', i: 0 });
    expect(seatPhase('phone', 3 * 150 + 6000, 6000)).toEqual({ stage: 'outro', i: 0 });
    expect(seatDone('phone', seatPhase('phone', 3 * 150 + 6000 + 3 * 150, 6000))).toBe(true);
    // held until the person walks: the loop never ends
    expect(seatPhase('phone', 600000).stage).toBe('loop');
    expect(seatPhoneFrame({ stage: 'intro', i: 2 })).toBe(2);
    expect(seatPhoneFrame({ stage: 'loop', i: 5 })).toBe(8);
    expect(seatPhoneFrame({ stage: 'outro', i: 1 })).toBe(10);
  });
  it('the book loops and closes with the frames 6-11', () => {
    expect(seatPhase('read', 0)).toEqual({ stage: 'loop', i: 0 });
    expect(seatPhase('read', 5000, 4000).stage).toBe('outro');
    expect(seatPhase('read', 4000, 4000).i).toBe(6);
  });
  it('picks the front, side or back variant by the way the seat faces', () => {
    expect(['down', 'up', 'left', 'right'].map((d) => seatView(d as 'up'))).toEqual(['front', 'back', 'side', 'side']);
  });
});

describe('carrying and sleeping', () => {
  it('a piece up to 24 x 32 px is carried as itself, a bigger one as the box', () => {
    expect(carryMode(18, 31)).toBe('real');
    expect(carryMode(24, 32)).toBe('real');
    expect(carryMode(25, 20)).toBe('box');
    expect(carryMode(16, 33)).toBe('box');
  });
  it('knows how the head lies on a bed, a futon and a sideways bed', () => {
    expect(sleepLayout('bed-tall-grey')).toEqual({ kind: 'upright', cover: 17 });
    expect(sleepLayout('futon-sky')?.kind).toBe('futon');
    expect(sleepLayout('bed-grey-blue')?.kind).toBe('side');
    expect(sleepLayout('bed-hosp-side-white')?.kind).toBe('side');
    expect(sleepLayout('sofa-grey')).toBeNull();
  });
});

describe('following a pose over the frames', () => {
  it('a phone put away plays out while the person stands still, and is cut short when they walk', async () => {
    const { PoseTracker } = await import('../src/world/pose-track');
    const t = new PoseTracker();
    const p = {};
    expect(t.see(p, '', 0, true)).toBeNull();
    expect(t.see(p, 'phone', 100, true)).toEqual({ pose: 'phone', elapsed: 0, outro: null });
    expect(t.see(p, 'phone', 700, true)).toEqual({ pose: 'phone', elapsed: 600, outro: null });
    // put away: the outro runs for 3 frames of 150 ms
    expect(t.see(p, '', 800, true)).toEqual({ pose: 'phone', elapsed: 0, outro: 0 });
    expect(t.see(p, '', 1000, true)?.outro).toBe(200);
    expect(t.see(p, '', 1300, true)).toBeNull();
    // walking away ends it at once
    t.see(p, 'phone', 2000, true);
    expect(t.see(p, '', 2100, false)).toBeNull();
    // a pose someone else holds starts from its first frame when we first see it
    const q = {};
    expect(t.see(q, 'sleep', 5000, true)).toEqual({ pose: 'sleep', elapsed: 0, outro: null });
  });
});
