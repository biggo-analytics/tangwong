import { carZone, type SpaceServerMsg } from '@tangwong/protocol';
import { expect, it } from 'vitest';
import { connect, inviteAndJoin, newHouse, signup } from './helpers';

type M = SpaceServerMsg;

it('people share a car: the first one drives, it stays where it is left, and only those inside have its zone', async () => {
  const owner = await signup('เจ้าของ');
  const guest = await signup('แขก');
  const house = await newHouse(owner.cookie, 'บ้านมีรถ');
  await inviteAndJoin(owner.cookie, guest.cookie, house.id);
  const url = `/api/houses/${house.id}/ws`;
  const a = await connect<M>(url, owner.cookie);
  const aw = await a.next('welcome');
  const g = await connect<M>(url, guest.cookie);
  const gw = await g.next('welcome');
  expect('cars' in gw).toBe(false);

  a.send({ t: 'decor.add', item: 'car-1', x: 300, y: 420 });
  const car = (await a.next('decor', (m) => m.decor.item === 'car-1')).decor;
  a.send({ t: 'move', x: 296, y: 410, dir: 'right' });
  g.send({ t: 'move', x: 370, y: 410, dir: 'left' });

  // first in takes the driver's seat, the next one the seat that is left, and then it is full
  a.send({ t: 'car.in', id: car.id });
  expect((await g.next('car.seats')).seats).toEqual([aw.sid, null]);
  g.send({ t: 'car.in', id: car.id });
  expect((await a.next('car.seats', (m) => m.seats[1] !== null)).seats).toEqual([aw.sid, gw.sid]);
  g.send({ t: 'car.drive', x: 310, y: 420, turn: 0 });
  await g.next('error', (m) => m.code === 'car_not_driver');
  // a decorator cannot pull a car away from under people
  a.send({ t: 'decor.move', id: car.id, x: 100, y: 100 });
  await a.next('error', (m) => m.code === 'car_in_use');

  // driving: others follow along; nobody changes seats on the way
  a.send({ t: 'car.drive', x: 330, y: 420, turn: 0 });
  expect(await g.next('car.at')).toMatchObject({ id: car.id, x: 330, y: 420, turn: 0 });
  g.send({ t: 'car.in', id: car.id, seat: 0 });
  await g.next('error', (m) => m.code === 'car_moving');
  // a jump is not driving: the driver is sent back
  a.send({ t: 'car.drive', x: 900, y: 420, turn: 0 });
  expect(await a.next('car.at')).toMatchObject({ x: 330, y: 420 });
  a.send({ t: 'car.drive', x: 350, y: 430, turn: 1, stop: true });
  const parked = (await g.next('decor', (m) => m.decor.id === car.id && m.decor.x !== 300)).decor;
  expect(parked).toMatchObject({ x: 350, y: 430, turn: 1 });
  expect('at' in (await g.next('car.seats', (m) => m.seats[1] === gw.sid && !m.at))).toBe(false);

  // the car's zone is for those inside: someone else asking for it stays where they were
  const late = await connect<M>(url, owner.cookie);
  const lw = await late.next('welcome');
  expect(lw.cars).toEqual([{ id: car.id, seats: [aw.sid, gw.sid] }]);
  expect(lw.decor?.find((d) => d.id === car.id)).toMatchObject({ x: 350, y: 430, turn: 1 });
  const state = {
    zone: carZone(car.id),
    status: 'work',
    mic: false,
    cam: false,
    share: false,
    sit: false,
    lock: false,
    call: false,
  };
  late.send({ t: 'state', ...state });
  g.send({ t: 'state', ...state });
  const told = await a.next('state', (m) => m.sid === gw.sid);
  expect(told.zone).toBe(carZone(car.id));
  const other = await a.next('state', (m) => m.sid === lw.sid);
  expect(other.zone).not.toBe(carZone(car.id));

  // the driver gets out; the passenger stays and takes the wheel
  a.send({ t: 'car.out' });
  expect((await g.next('car.seats', (m) => m.seats[0] === null)).seats).toEqual([null, gw.sid]);
  g.send({ t: 'car.in', id: car.id, seat: 0 });
  await a.next('car.seats', (m) => m.seats[0] === gw.sid);

  // getting out leaves the car's zone at once, whether or not the screen says so
  a.send({ t: 'car.in', id: car.id });
  await g.next('car.seats', (m) => m.seats[1] === aw.sid);
  a.send({ t: 'state', ...state });
  await g.next('state', (m) => m.sid === aw.sid && m.zone === carZone(car.id));
  a.send({ t: 'car.out' });
  await g.next('state', (m) => m.sid === aw.sid && m.zone === 'yard');

  // disconnecting on the move leaves the car where it got to
  g.send({ t: 'car.drive', x: 350, y: 460, turn: 1 });
  await a.next('car.at', (m) => m.y === 460);
  g.ws.close(1000);
  await a.next('car.seats', (m) => m.seats.every((s) => s === null));
  expect((await a.next('decor', (m) => m.decor.id === car.id && m.decor.y === 460)).decor.turn).toBe(1);

  // removing a car empties it
  a.send({ t: 'car.in', id: car.id });
  await a.next('car.seats', (m) => m.seats[0] === aw.sid);
  a.send({ t: 'decor.del', id: car.id });
  await a.next('car.seats', (m) => m.seats.length === 0);
  a.send({ t: 'car.in', id: car.id });
  await a.next('error', (m) => m.code === 'no_decor');
});
