import { ADDON_IDS, PLAN_IDS } from '@tangwong/protocol/plans';
import type { Context, Hono } from 'hono';
import * as v from 'valibot';
import { files, houseId, ownerOnly, space } from './access';
import { type App, fail, grantRevoked, limit } from './http';

const revision = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const id = v.pipe(v.string(), v.uuid());
const ownerAction = v.variant('action', [
  v.strictObject({ action: v.literal('trial'), revision }),
  v.strictObject({ action: v.literal('cancel'), revision }),
  v.strictObject({
    action: v.literal('request'),
    revision,
    offer: v.strictObject({
      plan: v.picklist(PLAN_IDS),
      cycle: v.picklist(['month', 'year']),
      addons: v.pipe(v.array(v.picklist(ADDON_IDS)), v.maxLength(ADDON_IDS.length)),
    }),
  }),
]);
const operatorAction = v.variant('action', [
  v.strictObject({ action: v.literal('decline'), revision, id }),
  v.strictObject({
    action: v.literal('approve'),
    revision,
    id,
    amount: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
    promo: v.boolean(),
  }),
]);

async function serve(c: Context<App>, uid: string | null) {
  const house = houseId(c);
  const write = c.req.method === 'POST';
  await limit(c, write ? 'plan-write' : 'plan-read');
  const input = write
    ? v.safeParse(uid === null ? operatorAction : ownerAction, await c.req.json().catch(() => null))
    : undefined;
  if (input && !input.success) throw fail(400, 'invalid_plan');
  const { used } = await files(c, house).monitorUsage();
  if (write && uid !== null) {
    const grant = c.get('grant');
    if (!grant || (await grantRevoked(c.env, uid, grant))) throw fail(403, 'expired');
  }
  const result = await space(c, house).managePlan(uid, used, input?.output);
  if ('error' in result) {
    const code = result.error;
    throw fail(
      code === 'no_house'
        ? 404
        : code === 'invalid_plan'
          ? 400
          : code === 'plan_unavailable' || code === 'owner_only'
            ? 403
            : 409,
      code,
    );
  }
  return c.json(result.view);
}

async function owner(c: Context<App>) {
  return serve(c, (await ownerOnly(c)).s.uid);
}

export function subscriptionRoutes(app: Hono<App>, admin: (c: Context<App>) => Promise<void>) {
  app.get('/api/houses/:id/subscription', owner);
  app.post('/api/houses/:id/subscription', owner);
  operatorRoutes(app, '/api/admin/houses/:id/subscription', admin);
}

export function operatorRoutes(app: Hono<App>, path: string, authorize: (c: Context<App>) => Promise<void>) {
  const operator = async (c: Context<App>) => {
    await authorize(c);
    return serve(c, null);
  };
  app.get(path, operator);
  app.post(path, operator);
}
