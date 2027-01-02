import type { SpaceServerMsg } from '@tangwong/protocol';
import { connect, inviteAndJoin, newHouse, signup } from './helpers';

/** A fresh house with an owner and two members. Each client has consumed its welcome. */
export async function chatCrew(name: string) {
  const a = await signup('ต้น');
  const b = await signup('แพรว');
  const c = await signup('บอย');
  const house = await newHouse(a.cookie, name);
  await inviteAndJoin(a.cookie, b.cookie, house.id);
  await inviteAndJoin(a.cookie, c.cookie, house.id);
  const path = `/api/houses/${house.id}/ws`;
  const open = async (cookie: string) => {
    const client = await connect<SpaceServerMsg>(path, cookie);
    await client.next('welcome');
    return client;
  };
  const ca = await open(a.cookie);
  const cb = await open(b.cookie);
  const cc = await open(c.cookie);
  return { a, b, c, house, path, ca, cb, cc };
}
