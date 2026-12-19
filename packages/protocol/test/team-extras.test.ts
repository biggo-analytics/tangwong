import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  applyExtra,
  EXTRA_FEATURES,
  type ExtraAction,
  ExtraActionSchema,
  type ExtraContext,
  type ExtraDraft,
  type ExtraState,
  eraseExtras,
  initialExtras,
  releaseApproval,
  releaseSteps,
  viewExtras,
} from '../src/team-extras';

const now = Date.parse('2026-05-10T16:50:00Z');
const member: ExtraContext = {
  now,
  uid: 'member',
  admin: false,
  members: ['member', 'other', 'admin'],
  enabled: EXTRA_FEATURES,
};
const other = { ...member, uid: 'other' };
const admin = { ...member, uid: 'admin', admin: true };
const span = { start: now + 3600000, end: now + 7200000 };
const note = {
  feature: 'knowledge',
  title: 'Guide',
  category: 'คู่มือ',
  body: 'One\nTwo',
  link: 'https://example.org/doc',
} as const;
const ticket = { feature: 'support', title: 'Help', feedback: true, slaHours: 24, body: 'Request' } as const;
const deal = { feature: 'crm', title: 'D01', scope: 'Scope', satang: 12345, expires: now + 1 } as const;
const create = (draft: ExtraDraft): ExtraAction => ({ kind: 'create', draft });
const update = (s: ExtraState, a: ExtraAction, ctx = member) => {
  const next = applyExtra(s, v.parse(ExtraActionSchema, a), ctx);
  if (typeof next === 'string') throw Error(next);
  return next;
};
const first = (draft: ExtraDraft, ctx = member) => update(initialExtras(), create(draft), ctx);
const reject = (s: ExtraState, a: ExtraAction, ctx = member) =>
  expect(applyExtra(s, a, ctx)).toEqual(expect.any(String));
const stage = (to: number): ExtraAction => ({ kind: 'stage', id: 1, to });

describe('project module privacy and integrity', () => {
  it('rejects data outside the action contract, including location, control characters and disguised URLs', () => {
    for (const draft of [
      { feature: 'checkin', mode: 'office', latitude: 1 },
      { feature: 'leave', ...span, reason: 'private' },
      { ...note, body: 'bad\u0000text' },
      { ...note, link: 'https://[' },
      { ...note, link: 'https://u:p@invalid.example/' },
      { ...note, link: 'javascript:alert(1)' },
      { ...note, link: 'http://example.org' },
      { ...note, uid: admin.uid },
      { ...ticket, slaHours: 0 },
      { ...deal, satang: 1.5 },
    ])
      expect(v.safeParse(ExtraActionSchema, { kind: 'create', draft }).success).toBe(false);
  });
  it('enforces visibility and toggles all modules for reads and writes, including admins', () => {
    const drafts: ExtraDraft[] = [
      note,
      ticket,
      deal,
      { feature: 'release', title: 'A' },
      { feature: 'checkin', mode: 'wfh' },
      { feature: 'content', title: 'Update', page: 'News', ...span },
      { feature: 'calendar', title: 'Meet', ...span },
      { feature: 'hiring', title: 'QA', code: 'X01' },
      { feature: 'leave', ...span },
      { feature: 'overtime', start: span.end, end: span.end + 500 },
    ];
    const state = drafts.reduce((s, d) => update(s, create(d), admin), initialExtras());
    expect(viewExtras(state, admin).entries).toHaveLength(EXTRA_FEATURES.length);
    expect(
      viewExtras(state, member)
        .entries.map((e) => e.feature)
        .sort(),
    ).toEqual(['calendar', 'content', 'knowledge', 'release', 'support']);
    expect(viewExtras(state, { ...member, uid: 'outsider' })).toEqual(initialExtras());
    reject(state, create(note), { ...member, uid: 'outsider' });
    const off = { ...admin, enabled: [] };
    expect(viewExtras(state, off)).toEqual(initialExtras());
    for (const row of state.entries) {
      reject(state, { kind: 'remove', id: row.id }, off);
      if (['leave', 'overtime', 'checkin', 'hiring', 'crm'].includes(row.feature))
        reject(state, { kind: 'remove', id: row.id });
    }
    for (const d of drafts) reject(state, create(d), off);
    reject(state, create(deal));
    expect(eraseExtras(state, admin.uid).entries).toEqual([]);
  });
  it('allows edits only on matching drafts by the original author and never changes IDs', () => {
    const s = first(note);
    const edit: ExtraAction = { kind: 'edit', id: 1, draft: { ...note, title: 'Updated' } };
    reject(s, edit, admin);
    reject(s, { ...edit, draft: ticket });
    reject(s, { kind: 'remove', id: 1 }, other);
    const next = update(s, edit);
    expect(next.entries[0]).toMatchObject({ title: 'Updated', id: 1 });
    expect(s.entries[0]).toMatchObject({ title: 'Guide' });
    const removed = update(next, { kind: 'remove', id: 1 }, admin);
    expect(update(removed, create(ticket)).entries[0]?.id).toBe(2);
    reject(removed, { kind: 'remove', id: 1 });
    const full = Array.from({ length: 80 }, (_, i) => ({ ...s.entries[0]!, id: i + 1 }));
    reject({ seq: 80, entries: full }, create(note));
  });
  it('requires sequential evidence including independent production approval and invalidates dependent steps on erasure', () => {
    let s = first({ feature: 'release', title: 'v1' });
    const verify = (step: number): ExtraAction => ({
      kind: 'verify',
      id: 1,
      step,
      evidence: 'https://example.org/review',
    });
    reject(s, verify(0), other);
    reject(s, verify(1));
    for (let i = 0; i < releaseSteps.length; i++) {
      if (i === releaseApproval) {
        reject(s, verify(i));
        reject(s, verify(i), { ...member, admin: true });
      }
      s = update(s, verify(i), i === releaseApproval ? admin : member);
    }
    expect(s.entries[0]?.evidence).toHaveLength(releaseSteps.length);
    reject(s, verify(0));
    const clean = eraseExtras(s, admin.uid);
    expect(clean.entries[0]?.stage).toBe(releaseApproval);
    expect(clean.entries[0]?.evidence).toHaveLength(releaseApproval);
    expect(eraseExtras(s, 'unknown')).toEqual(s);
  });
  it('enforces author privacy, overlap and distinct reviewer for leave and overtime', () => {
    let s = first({ feature: 'leave', ...span });
    expect(viewExtras(s, other)).toEqual(initialExtras());
    expect(viewExtras(s, member).entries).toHaveLength(1);
    reject(s, create({ feature: 'overtime', ...span }));
    reject(s, create({ feature: 'overtime', start: now, end: now + 86_400_001 }));
    reject(s, create({ feature: 'calendar', title: 'Meet', start: now, end: now }));
    const decision: ExtraAction = { kind: 'decide', id: 1, approved: false };
    reject(s, decision, { ...member, admin: true });
    reject(s, decision, other);
    s = update(s, decision, admin);
    reject(s, decision, admin);
    expect(s.entries[0]?.stage).toBe(2);
    s = update(s, create({ feature: 'overtime', ...span }));
    s = update(s, { ...decision, id: 2, approved: true }, admin);
    expect(s.entries[0]?.stage).toBe(1);
    expect(JSON.stringify(eraseExtras(s, admin.uid))).not.toContain('admin');
  });
  it('supports a single voluntary check-in per Bangkok day and owner-only same-day checkout', () => {
    const draft = { feature: 'checkin', mode: 'office' } as const;
    const s = first(draft);
    reject(s, create(draft));
    const checkout: ExtraAction = { kind: 'checkout', id: 1 };
    reject(s, checkout, admin);
    const done = update(s, checkout);
    reject(done, checkout);
    const tomorrow = { ...member, now: now + 600000 };
    reject(s, checkout, tomorrow);
    expect(update(s, create(draft), tomorrow).entries).toHaveLength(2);
  });
  it('claims each ticket only once and binds the reply to its handler', () => {
    const s = first(ticket);
    const claim: ExtraAction = { kind: 'claim', id: 1 };
    const resolve: ExtraAction = { kind: 'resolve', id: 1, reply: 'Resolved' };
    reject(s, resolve);
    const claimed = update(s, claim, other);
    reject(claimed, claim, admin);
    expect(update(claimed, claim, { ...admin, members: [member.uid, admin.uid] }).entries[0]?.handler).toBe(admin.uid);
    reject(claimed, resolve);
    reject(claimed, { kind: 'edit', id: 1, draft: ticket });
    const done = update(claimed, resolve, other);
    expect(done.entries[0]).toMatchObject({ stage: 2, reply: 'Resolved' });
    expect(eraseExtras(done, other.uid)).toEqual(s);
  });
  it('requires reviewed content before publishing, and validates calendar ranges when editing', () => {
    const post = { feature: 'content', title: 'Post', page: 'News', ...span } as const;
    const s = first(post);
    reject(s, stage(2));
    reject(s, stage(1), other);
    reject(s, { kind: 'edit', id: 1, draft: { ...post, end: post.start } });
    const review = update(s, stage(1));
    reject(review, stage(2), { ...member, admin: true });
    const ok = update(review, stage(2), admin);
    expect(update(ok, stage(3)).entries[0]).toMatchObject({ stage: 3, reviewer: admin.uid });
    reject(first(note), stage(1));
  });
  it('bounds quote expiry and hiring transitions', () => {
    reject(initialExtras(), create({ ...deal, expires: now }), admin);
    const open = first(deal, admin);
    reject(open, stage(2), admin);
    const quote = update(open, stage(1), admin);
    reject(quote, stage(2), { ...admin, now: now + 1 });
    expect(update(quote, stage(3), admin).entries[0]?.stage).toBe(3);
    const hired = [1, 2, 3, 4].reduce(
      (s, to) => update(s, stage(to), admin),
      first({ feature: 'hiring', title: 'QA', code: 'X01' }, admin),
    );
    reject(hired, stage(2), admin);
  });
});

it('allows only admins to configure a shared check-in site and hides it when disabled', () => {
  const site = { latE4: 123456, lonE4: 1000000, radius: 100 };
  const configure: ExtraAction = { kind: 'site', site };
  reject(initialExtras(), configure);
  reject(initialExtras(), configure, { ...admin, enabled: [] });
  const s = update(initialExtras(), configure, admin);
  expect(viewExtras(s, member).site).toEqual(site);
  expect(viewExtras(s, { ...member, enabled: [] }).site).toBeUndefined();
  expect(update(s, create(note)).site).toEqual(site);
  expect(update(s, { kind: 'site', site: null }, admin)).toEqual(initialExtras());
  expect(v.safeParse(ExtraActionSchema, { kind: 'site', site: { ...site, latE4: 900001 } }).success).toBe(false);
});

it('enforces calendar availability across edits and excludes personal records, including those of the approver', () => {
  const event = { feature: 'calendar', title: 'A', ...span } as const;
  const s = first(event);
  reject(s, create(event), admin);
  const t = update(s, create({ ...event, start: span.end, end: span.end + 60000 }));
  reject(t, { kind: 'edit', id: 2, draft: event });
  reject(t, create(event));
  expect(update(t, { kind: 'edit', id: 1, draft: event }).entries).toHaveLength(2);
  expect(update(first({ feature: 'leave', ...span }), create(event), admin).entries).toHaveLength(2);
});
