import type { AnalyticsConfig } from '@tangwong/protocol';
import { sign } from './auth';

const VALID = /^G-[A-Z0-9]{4,20}$/;

/**
 * The Google Analytics settings for the client (ADR 0029), or nothing when the site has no valid Measurement ID. The
 * user id is an HMAC of the member id under a key derived from the session secret: stable for one person across
 * devices, and neither the id nor reversible to it.
 */
export async function analyticsOf(env: Env, uid: string | undefined): Promise<{ analytics?: AnalyticsConfig }> {
  const id = env.GA_MEASUREMENT_ID?.trim();
  if (!id || !VALID.test(id)) return {};
  if (!uid) return { analytics: { id } };
  return { analytics: { id, user: (await sign(`${env.SESSION_SECRET}\u0000analytics`, uid)).slice(0, 22) } };
}
