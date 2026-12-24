import { type MeetingCalculations, meetApply, meetInitial, meetView } from '@tangwong/meeting';
import {
  applyOffice,
  type BookingPlan,
  initialOffice,
  initialSocial,
  prepareSocialViews,
  viewSocial,
} from '@tangwong/protocol';
import { it } from 'vitest';
import { meetingMembers, workerMeeting } from '../src/meeting-rust';
import { workerBooking } from '../src/office-rust';
import { voteCounts } from '../src/selection-rust';
import { compare, type Probe } from './compare';
import { booking, house, meeting, member, now, referenceMembers, roomPeers, roster } from './meeting-fixtures';
import { ballots } from './phase2-fixtures';

for (const n of [8, 50]) {
  it(`compares meeting start, view and final summary at ${n} people`, () => {
    const ctx = { now, staff: false, inRoom: true, rng: { int: (bound: number) => Math.floor(bound / 2) } };
    const peers = roomPeers(n);
    compare(
      `meeting members ${n}`,
      1800,
      () => referenceMembers(peers).length,
      () => meetingMembers(peers, 'meet').length,
    );
    const action = roster(n);
    const state = meeting(n);
    const started = meetApply(state, action, ctx);
    if (!started.ok) throw Error('start failed');
    const standup = started.state;
    const initial = meetInitial();
    const start =
      (calc?: MeetingCalculations): Probe =>
      () => {
        const r = meetApply(initial, action, ctx, calc);
        if (!r.ok) throw Error('start failed');
        return r.state.standup!.order.reduce((sum, p, i) => sum + (i + 1) * p.uid.charCodeAt(1), 0);
      };
    const view =
      (calc?: MeetingCalculations): Probe =>
      () =>
        meetView(state, now, calc).updates.length;
    const finish =
      (calc?: MeetingCalculations): Probe =>
      () => {
        const r = meetApply(standup, { t: 'end', by: member(0) }, ctx, calc);
        if (!r.ok) throw Error('end failed');
        return r.state.history[0]!.blockers.length;
      };
    compare(`meeting speakers ${n}`, 1400, start(), start(workerMeeting));
    compare(`meeting updates ${n}`, 600, view(), view(workerMeeting));
    compare(`meeting summary ${n}`, 600, finish(), finish(workerMeeting));
  });
}

for (const n of [4, 32, 59]) {
  it(`measures office insertion with ${n} bookings`, () => {
    const state = { ...initialOffice(), bookings: Array.from({ length: n }, (_, i) => booking(i * 2)) };
    const { zone, start, end, title } = booking(3);
    const probe =
      (plan?: BookingPlan): Probe =>
      () => {
        const out = applyOffice(state, { kind: 'book', zone, title, start, end }, house, plan);
        if (typeof out === 'string') throw Error(out);
        return out.bookings[2]!.id;
      };
    compare(`office insertion ${n}`, 2200, probe(), probe(workerBooking));
  });
}

for (const n of [10, 20, 30, 50]) {
  it(`measures complete vote broadcasts at ${n} recipients`, () => {
    const s = { ...initialSocial(), votes: [ballots(128), { ...ballots(32, 5), id: 2, named: true }] };
    const uids = Array.from({ length: n }, (_, i) => member(i).uid);
    const probe =
      (batch: boolean): Probe =>
      () => {
        const project = batch
          ? prepareSocialViews(s, 3, voteCounts)
          : (uid: string) => viewSocial(s, uid, 3, voteCounts);
        let total = 0;
        for (const uid of uids)
          for (const v of project(uid).votes ?? [])
            if (v.type === 'choice') total += v.options[0]!.count + Number(v.options[0]!.voted);
        return total;
      };
    compare(`vote broadcast ${n}`, Math.ceil(4500 / n), probe(false), probe(true));
  });
}
