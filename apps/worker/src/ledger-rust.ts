import type { Leg } from './bank-do';
import { scratchView, wasm } from './wasm';

export const ACCOUNT_RE = /^(sys:|bot:|escrow:)?[A-Za-z0-9_.:@-]{1,80}$/;

/** Check account syntax on the host. Preserve the order of JS addition across pages. */
export function ledgerStatus(legs: Leg[]) {
  if (!legs.length) return 'bad_legs';
  const values = scratchView();
  const capacity = values.byteLength / 8;
  let sum = 0;
  for (let start = 0; start < legs.length; start += capacity) {
    const n = Math.min(legs.length - start, capacity);
    for (let i = 0; i < n; i++) {
      const { account, amount } = legs[start + i]!;
      if (!ACCOUNT_RE.test(account) || typeof amount !== 'number') return 'bad_legs';
      values.setFloat64(i * 8, amount, true);
    }
    sum = wasm.ledger_sum(n, sum);
    if (Number.isNaN(sum)) return 'bad_legs';
  }
  return sum === 0 ? undefined : 'unbalanced';
}
