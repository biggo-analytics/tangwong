import type { TeamFeature } from './team';

/** Public catalogue. Prices are whole baht for one house before tax. Never a payment authorization. */
export const PLANS = {
  free: { name: 'Free', members: 8, rooms: 1, storageMB: 100, minutes: 0, price: 0, annual: 0 },
  lite: { name: 'Lite', members: 25, rooms: 1, storageMB: 500, minutes: 0, price: 249, annual: 2739 },
  team: { name: 'Team', members: 50, rooms: 5, storageMB: 1000, minutes: 300, price: 790, annual: 7900 },
  business: { name: 'Business', members: 100, rooms: 10, storageMB: 3000, minutes: 1200, price: 1690, annual: 16900 },
} as const;
export const ADDONS = {
  people: { price: 99 },
  work: { price: 149 },
  connect: { price: 149 },
  voice: { price: 149 },
  insights: { price: 299 },
} as const;
export const INTRO_PRICE = 199;
export const INTRO_MONTHS = 3;
export const INTRO_HOUSES = 25;
export const TRIAL_DAYS = 14;
export type Plan = keyof typeof PLANS;
export type Addon = keyof typeof ADDONS;
export type Cycle = 'month' | 'year';
export interface Offer {
  plan: Plan;
  addons: Addon[];
  cycle: Cycle;
}
export interface Quote extends Offer {
  /** Payable for this period. The annual bill includes twelve months of add-ons. */
  total: number;
  regular: number;
  firstYear: number;
  members: number;
  rooms: number;
  storageMB: number;
  minutes: number;
}
export const PLAN_IDS = Object.keys(PLANS) as Plan[];
export const ADDON_IDS = Object.keys(ADDONS) as Addon[];
export function addonsFor(plan: Plan): Addon[] {
  return plan === 'lite' ? [...ADDON_IDS] : plan === 'team' ? ['insights'] : [];
}
export function quote({ plan, addons, cycle }: Offer, promo = false): Quote | undefined {
  const available = addonsFor(plan);
  if (
    !PLAN_IDS.includes(plan) ||
    (cycle !== 'month' && cycle !== 'year') ||
    new Set(addons).size !== addons.length ||
    addons.some((id) => !available.includes(id))
  )
    return;
  const selected = available.filter((id) => addons.includes(id));
  const p = PLANS[plan];
  const extras = selected.reduce((sum, id) => sum + ADDONS[id].price, 0);
  const regular = cycle === 'year' ? p.annual + extras * 12 : p.price + extras;
  const discount = promo && plan === 'lite' && cycle === 'month' ? p.price - INTRO_PRICE : 0;
  return {
    plan,
    addons: selected,
    cycle,
    total: regular - discount,
    regular,
    firstYear: cycle === 'year' ? regular : regular * 12 - discount * INTRO_MONTHS,
    members: p.members + (selected.includes('people') ? 25 : 0),
    rooms: p.rooms + (selected.includes('work') ? 2 : 0),
    storageMB: p.storageMB,
    minutes: p.minutes + (selected.includes('voice') ? 300 : 0),
  };
}

export interface Needs {
  members: number;
  rooms: number;
  minutes: number;
  daily: boolean;
  work: boolean;
  connect: boolean;
  insights: boolean;
  automation: boolean;
  cycle: Cycle;
  promo: boolean;
}
export function quoteOffers(needs: Needs): Quote[] {
  const { members, rooms, minutes, cycle, promo } = needs;
  if (![members, rooms, minutes].every(Number.isSafeInteger) || members < 1 || rooms < 1 || minutes < 0) return [];
  const offers: Quote[] = [];
  for (const plan of PLAN_IDS) {
    const addons: Addon[] = [];
    if (plan === 'free' && (needs.daily || needs.connect || needs.work || needs.insights || needs.automation)) continue;
    if (plan === 'lite') {
      if (members > PLANS.lite.members) addons.push('people');
      if (rooms > PLANS.lite.rooms || needs.work) addons.push('work');
      if (needs.connect || needs.automation) addons.push('connect');
      if (minutes > 0) addons.push('voice');
    }
    if (plan !== 'business' && (needs.insights || needs.automation)) addons.push('insights');
    const q = quote({ plan, addons, cycle }, promo);
    if (q && q.members >= members && q.rooms >= rooms && q.minutes >= minutes) offers.push(q);
  }
  return offers.sort((a, b) => a.total - b.total || b.rooms - a.rooms);
}

/** Entitlements never enable a room switch. HR tools stay outside the public pilot. */
export function planFeatures(offer: Offer): TeamFeature[] {
  const { plan, addons } = offer;
  const bundled = plan === 'team' || plan === 'business';
  const features: TeamFeature[] = ['work', 'meeting', 'room'];
  if (plan !== 'free') features.push('morning', 'evening', 'help', 'dashboard');
  if (bundled || addons.includes('work'))
    features.push('release', 'knowledge', 'support', 'calendar', 'content', 'availability');
  const connect = bundled || addons.includes('connect');
  if (connect) features.push('trello', 'github', 'slack', 'line');
  if (plan === 'business' || addons.includes('insights')) {
    features.push('manager', 'search', 'workload', 'executive', 'timesheet');
    if (connect) features.push('automation');
  }
  return features;
}

export type SubscriptionRequest =
  | { action: 'trial'; revision: number }
  | { action: 'cancel'; revision: number }
  | { action: 'request'; revision: number; offer: Offer };
export type PlanDecision =
  | { action: 'decline'; revision: number; id: string }
  | { action: 'approve'; revision: number; id: string; amount: number; promo: boolean };
export interface SubscriptionEvent {
  at: number;
  kind: 'enroll' | 'trial' | 'request' | 'cancel' | 'approve' | 'decline';
  offer: Quote;
  until?: number;
  pricePaid?: number;
}
export interface SubscriptionView {
  managed: boolean;
  revision: number;
  current: Quote;
  introLeft?: number;
  trialAvailable: boolean;
  trial: boolean;
  until?: number;
  usage: { members: number; rooms: number; bytes: number; seconds: number };
  pending?: { id: string; at: number; offer: Quote };
  next?: { offer: Quote; from: number; until: number };
  history: SubscriptionEvent[];
}
