import { useEffect, useRef } from 'preact/hooks';
import { DECOR_BY_ID } from '../art/decor';
import { toast } from '../lib/store';
import type { World } from '../world/engine';
import '../styles/cars.css';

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
    <div class="car-card px">
      <div class="car-head">
        <strong>
          ที่นั่ง {taken}/{car.seats.length}
        </strong>
        <span>{taken > 1 ? `คุยกันในรถ ${taken} คน` : 'คุยกันได้เมื่อมีคนขึ้นมา'}</span>
      </div>
      <div class="car-seats">
        {car.seats.map((seat, i) => (
          <button
            key={i}
            type="button"
            class={`car-seat${seat ? ' taken' : ''}${seat?.me ? ' me' : ''}`}
            disabled={!!seat}
            onClick={() => world.boardCar(i)}
          >
            {i === 0 && <Wheel />}
            <span>{seat ? (seat.me ? `${seat.name} (คุณ)` : seat.name) : i === 0 ? 'ที่คนขับ' : 'ว่าง'}</span>
          </button>
        ))}
      </div>
      <button type="button" class="btn sm primary car-out" onClick={() => world.leaveCar()}>
        {keys && <kbd>E</kbd>}
        ลงรถ
      </button>
    </div>
  );
}

const Wheel = () => (
  <svg viewBox="0 0 16 16" width="14" height="14" aria-label="คนขับ" role="img">
    <path
      d="M8 2a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm0 6v6M8 8 2.6 6M8 8l5.4-2"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
    />
  </svg>
);
