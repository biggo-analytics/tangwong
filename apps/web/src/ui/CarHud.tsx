import { useEffect, useRef } from 'preact/hooks';
import { DECOR_BY_ID } from '../art/decor';
import { toast } from '../lib/store';
import type { World } from '../world/engine';
import '../styles/cars.css';
import { Portrait } from './common';

/** The card of the car I stand by (get in) or sit in (seats, get out). */
export function CarHud({ world, keys }: { world: World; keys: boolean }) {
  const car = world.car.value;
  const said = world.carSay.value;
  useEffect(() => {
    if (said) toast(said.text);
  }, [said]);

  // who drives, while I am in the car: a change is said once
  const driver = useRef<{ id: number; sid: number | null } | null>(null);
  useEffect(() => {
    const now = car?.inside ? { id: car.id, sid: car.seats[0]?.sid ?? null } : null;
    const was = driver.current;
    driver.current = now;
    if (!now || was?.id !== now.id || was.sid === now.sid) return;
    const seat = car?.seats[0];
    if (!seat) toast('ที่คนขับว่างอยู่');
    else if (!seat.me) toast(`${seat.name}เป็นคนขับ`);
  }, [car]);

  if (!car) return null;
  const name = DECOR_BY_ID.get(car.item)?.th.replace(/ \(.*\)$/, '') ?? 'รถ';
  const taken = car.seats.filter(Boolean).length;
  if (!car.inside) {
    const full = taken === car.seats.length;
    return (
      <div class="prompt px car-near">
        {keys && <kbd>E</kbd>}
        <span>
          {name} · {full ? 'เต็มแล้ว' : `ว่าง ${car.seats.length - taken} จาก ${car.seats.length} ที่`}
        </span>
        <button type="button" class="btn sm primary" disabled={full} onClick={() => world.boardCar()}>
          ขึ้นรถ
        </button>
      </div>
    );
  }
  return (
    <>
      <div class="car-talk px" role="status">
        <Glyph d={SPEAKER} />
        <span>{taken > 1 ? `คุยกันในรถ ${taken} คน` : 'คุยกันได้เมื่อมีคนขึ้นมา'}</span>
      </div>
      <div class="car-card px">
        <div class="car-head">
          <strong>ที่นั่ง</strong>
          <strong>
            {taken}/{car.seats.length}
          </strong>
        </div>
        <div class="car-seats">
          {car.seats.map((seat, i) => (
            <button
              key={i}
              type="button"
              class={`car-seat${seat?.me ? ' me' : ''}`}
              aria-label={`${i === 0 ? 'ที่คนขับ' : `ที่นั่ง ${i + 1}`} ${seat ? seat.name : 'ว่าง'}`}
              disabled={!!seat}
              onClick={() => world.boardCar(i)}
            >
              {i === 0 && seat && (
                <span class="car-wheel">
                  <Glyph d={WHEEL} />
                </span>
              )}
              {seat ? <Portrait pid={seat.pid} /> : <Glyph d={i === 0 ? WHEEL : SEAT} />}
              <span class="car-name">{seat ? seat.name : i === 0 ? 'คนขับว่าง' : 'ว่าง'}</span>
            </button>
          ))}
        </div>
        <button type="button" class="btn sm primary car-out" onClick={() => world.leaveCar()}>
          {keys && <kbd>E</kbd>}
          ลงรถ
        </button>
      </div>
    </>
  );
}

const WHEEL =
  'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 6.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM12 14.5V21M9.7 11 3.5 9.5m10.8 1.5 6.2-1.5';
const SEAT = 'M7 4h7a2 2 0 0 1 2 2v7H7zM5 13h13v4H5zM7 17v3M16 17v3';
const SPEAKER = 'M4 9v6h4l5 4V5L8 9H4zm12-1a5 5 0 0 1 0 8';

const Glyph = ({ d }: { d: string }) => (
  <svg class="car-glyph" viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
