import '../styles/life.css';
import {
  ARCADE_MS,
  CARE_WAIT_MS,
  CROPS,
  type Crop,
  FESTIVALS,
  type Festival,
  type GardenPlot,
  type LifeAction,
  type Look,
  type Member,
  OUTFIT_SLOTS,
  type OutfitSlot,
  PARTY_WAIT_MS,
  petMeter,
  plotStep,
  WEATHERS,
  type Weather,
} from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as A from '../art/art.js';
import { DECOR_BY_ID, decorStyle } from '../art/decor';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { me, toast } from '../lib/store';
import { useVisibleTick } from '../lib/visible-tick';
import { APPLIANCES, type Appliance, drawHouseDog, lifeControls } from '../world/life-scene';
import { ensurePerson } from '../world/people';
import { SceneEffects } from './LifeScene';
import { chooseDisplay, houseDisplay } from './ViewPicker';

type Panel = { house: HouseSession; close: () => void; members?: Member[] };
const send = (house: HouseSession, action: LifeAction) => house.send({ t: 'life', action });
const FARM_POSE = { plant: 'dig', water: 'water', harvest: 'harvest' } as const;
const CROP: Record<Crop, string> = { carrot: 'แครอต', corn: 'ข้าวโพด', tomato: 'มะเขือเทศ' };
const WEATHER: Record<Weather, string> = { clear: 'ฟ้าโปร่ง', rain: 'ฝนตก', storm: 'ฝนฟ้าคะนอง', wind: 'ลมพัด' };
const PARTY: Record<Festival, string> = { off: 'วันธรรมดา', songkran: 'สงกรานต์', krathong: 'ลอยกระทง', newyear: 'ปีใหม่' };
const PLAY = { songkran: 'สาดน้ำ', krathong: 'ปล่อยกระทง', newyear: 'จุดพลุ' };
const CLOTHES: Record<OutfitSlot, string> = {
  casual: 'อยู่บ้าน',
  work: 'ทำงาน',
  meet: 'ประชุม',
  games: 'เล่นเกม',
  party: 'งานเลี้ยง',
};
const FURNITURE: Record<Appliance, [string, string]> = {
  fridge: ['ตู้เย็น', 'fridge-blue'],
  coffee: ['เครื่องชงกาแฟ', 'coffee-machine'],
  jukebox: ['ตู้เพลง', 'boombox'],
  tv: ['ทีวี', 'tv-old'],
  bed: ['เตียงนอน', 'bed-sky'],
};

function DogPreview({ house }: Pick<Panel, 'house'>) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { play, feed } = house.life.value.dog;
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    const draw = () => {
      const now = house.serverNow();
      const playing = now - play < 4500;
      const eating = now - feed < 4500;
      g.clearRect(0, 0, 48, 26);
      g.fillStyle = '#659743';
      g.fillRect(11, 21, 25, 2);
      drawHouseDog(
        g,
        {
          x: playing ? 21 + Math.round(5 * Math.sin(now / 250)) : 21,
          y: 22,
          left: false,
          stepping: false,
          playing,
          eating,
        },
        now,
      );
    };
    draw();
    if (
      house.serverNow() - Math.max(play, feed) >= 4500 ||
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    const id = setInterval(() => {
      draw();
      if (house.serverNow() - Math.max(play, feed) >= 4500) clearInterval(id);
    }, 100);
    return () => clearInterval(id);
  }, [house, play, feed]);
  return <canvas class="life-dog" ref={ref} width={48} height={26} role="img" aria-label="น้องด่าง" />;
}

function Preview({ house }: Pick<Panel, 'house'>) {
  if (!lifeControls(house).effects.value) return null;
  return (
    <div class="life-preview" aria-hidden="true">
      <SceneEffects house={house} />
    </div>
  );
}

function Pet({ house }: Panel) {
  const dog = house.life.value.dog;
  const now = house.serverNow();
  const careAge = now - Math.max(dog.feed, dog.play);
  useVisibleTick(
    careAge < CARE_WAIT_MS || (dog.walk && dog.walk.until > now) ? 1000 : careAge < 21_600_000 ? 60_000 : null,
  );
  const walk = dog.walk && dog.walk.until > now ? dog.walk : null;
  const mine = walk?.uid === house.uid;
  const friend = walk && house.roster.value.find((p) => p.uid === walk.uid);
  return (
    <>
      <div class="life-feature">
        <DogPreview house={house} />
        <div>
          <h3>น้องด่าง</h3>
          {walk && (mine || friend) ? (
            <p>
              เดินกับ{mine ? 'คุณ' : friend?.name} · อีก {Math.ceil((walk.until - now) / 60000)} นาที
            </p>
          ) : (
            <p>กำลังรอเพื่อนอยู่ใต้ถุนบ้าน</p>
          )}
        </div>
      </div>
      {(['feed', 'play'] as const).map((act) => {
        const value = petMeter(dog[act], now);
        const wait = dog[act] ? Math.max(0, Math.ceil((dog[act] + CARE_WAIT_MS - now) / 1000)) : 0;
        const meter = act === 'feed' ? 'ความอิ่ม' : 'ความสุข';
        return (
          <div class="life-line" key={act}>
            <div class="life-meter">
              <span>
                {meter} {value}%
              </span>
              <progress aria-label={meter} max={100} value={value} />
            </div>
            <button type="button" class="btn" disabled={wait > 0} onClick={() => send(house, { kind: 'care', act })}>
              {act === 'feed' ? 'ให้อาหาร' : 'โยนบอลเล่น'}
              {wait ? ` · ${wait} วิ` : ''}
            </button>
          </div>
        );
      })}
      <div class="life-row">
        {mine || (friend && house.can('decor')) ? (
          <button class="btn" type="button" onClick={() => send(house, { kind: 'follow', on: false })}>
            พากลับบ้าน
          </button>
        ) : (
          <button
            class="btn primary"
            type="button"
            disabled={!!friend}
            onClick={() => send(house, { kind: 'follow', on: true })}
          >
            ชวนเดินเล่น 10 นาที
          </button>
        )}
      </div>
      <p>ดูน้องด่างเดินตามในแผนที่ 2D ทุกคนช่วยดูแลได้ ความอิ่มและความสุขค่อย ๆ ลดลงใน 6 ชั่วโมง</p>
    </>
  );
}

function Sprout({ plot }: { plot: GardenPlot | null }) {
  const crop = plot?.crop;
  return (
    <svg viewBox="0 0 42 24" width="84" height="48" shape-rendering="crispEdges" aria-hidden="true">
      <path fill="#804931" d="M4 19h34v4H4z" />
      <path fill="#b36f45" d="M4 17h34v4H4zM6 15h30v2H6z" />
      <path fill="#d89451" d="M9 16h6v2H9zM24 19h6v1h-6zM31 16h4v1h-4z" />
      {plot && (
        <>
          <path fill="#266441" d="M20 7h2v11h-2zM14 9h5v2h2v3h-4v-2h-3zM22 9h2V7h4v3h-2v2h-4z" />
          {plot.drops > 0 && (
            <path fill="#7aba35" d="M18 3h3v3h1v4h-3V7h-1zM21 6h2V4h4v2h-2v2h-4zM12 8h4v1h2v2h-4v-1h-2z" />
          )}
          {plot.drops === 2 &&
            (crop === 'carrot' ? (
              <path fill="#ff8b2a" d="M17 11h8v5h-2v3h-3v-2h-2v-2h-1z" />
            ) : crop === 'tomato' ? (
              <path fill="#f5533c" d="M12 11h6v5h-6zM24 13h6v5h-6z" />
            ) : (
              <path fill="#ffce3d" d="M16 4h4v9h-4zM23 8h4v8h-4z" />
            ))}
        </>
      )}
    </svg>
  );
}

function Garden({ house }: Panel) {
  const { plots, produce } = house.life.value;
  const [crop, pick] = useState<Crop>('carrot');
  const now = house.serverNow();
  useVisibleTick(plots.some((p) => p && p.ready > now) ? 1000 : null);
  return (
    <>
      <h3>สวนของบ้าน</h3>
      <p>ปลูกเมล็ดในแปลงว่าง ช่วยกันรดน้ำ 2 ครั้ง ห่างกัน 30 วินาที รออีก 30 วินาทีแล้วเก็บเข้าตู้เย็น</p>
      <div class="life-row">
        {CROPS.map((c) => (
          <button type="button" key={c} class="btn sm" aria-pressed={c === crop} onClick={() => pick(c)}>
            {CROP[c]}
          </button>
        ))}
      </div>
      <div class="life-plots">
        {plots.map((plot, i) => {
          const step = plot ? plotStep(plot, now) : 'plant';
          const label =
            step === 'plant'
              ? `ปลูก${CROP[crop]}`
              : step === 'water'
                ? 'รดน้ำ'
                : step === 'harvest'
                  ? 'เก็บเกี่ยว'
                  : `รอ ${Math.ceil((plot!.ready - now) / 1000)} วิ`;
          return (
            <button
              type="button"
              key={i}
              disabled={step === 'grow'}
              aria-label={`${label} แปลง ${i + 1}`}
              onClick={() => {
                if (step === 'plant') send(house, { kind: 'plant', crop, plot: i });
                else if (step !== 'grow') send(house, { kind: step, plot: i });
                // the same on the map: dig the soil, water it, pick the crop (the pose lasts until I walk)
                const world = lifeControls(house).world;
                if (step !== 'grow' && world && world.pose.value !== FARM_POSE[step]) world.setPose(FARM_POSE[step]);
              }}
            >
              <small>
                แปลง {i + 1} · {plot ? CROP[plot.crop] : 'ว่าง'}
              </small>
              <Sprout plot={plot} />
              <b>{label}</b>
              {plot && <small>รดน้ำแล้ว {plot.drops}/2</small>}
            </button>
          );
        })}
      </div>
      <p>ในตู้เย็น · {CROPS.map((c) => `${CROP[c]} ${produce[c]}`).join(' · ')}</p>
    </>
  );
}

function Sky({ house }: Panel) {
  const { weather } = house.life.value;
  const ui = lifeControls(house);
  return (
    <>
      <h3>อากาศทั้งบ้าน · {WEATHER[weather]}</h3>
      <Preview house={house} />
      {house.can('decor') ? (
        <div class="life-row">
          {WEATHERS.map((w) => (
            <button
              type="button"
              class="btn"
              key={w}
              aria-pressed={weather === w}
              onClick={() => send(house, { kind: 'weather', weather: w })}
            >
              {WEATHER[w]}
            </button>
          ))}
        </div>
      ) : (
        <p>คนที่มีสิทธิ์แต่งบ้านเปลี่ยนสภาพอากาศได้</p>
      )}
      <h4>เฉพาะหน้าจอนี้</h4>
      <label>
        <input
          type="checkbox"
          checked={ui.effects.value}
          onChange={(e) => {
            ui.effects.value = e.currentTarget.checked;
          }}
        />{' '}
        แสดงอากาศและเทศกาลบนแผนที่
      </label>
      <label>
        <input
          type="checkbox"
          checked={ui.ambience.value}
          onChange={(e) => {
            ui.ambience.value = e.currentTarget.checked;
          }}
        />{' '}
        เปิดเสียงฝน ฟ้าร้อง และลมตามสภาพอากาศ
      </label>
      <p>ฟ้าโปร่งไม่มีเสียง ระบบจะหยุดเสียงบรรยากาศเมื่อสลับแท็บ</p>
    </>
  );
}

function Celebrations({ house }: Panel) {
  const { festival, party } = house.life.value;
  const wait = party.at > 0 && house.serverNow() < party.at + PARTY_WAIT_MS;
  useVisibleTick(wait ? 500 : null);
  return (
    <>
      <button type="button" class="btn primary" onClick={() => lifeControls(house).open?.('seasons')}>
        เทศกาลของบ้าน · ดูปฏิทินและเล่นด้วยกัน
      </button>
      <h3>กิจกรรมด่วน · {PARTY[festival]}</h3>
      <Preview house={house} />
      {house.can('decor') ? (
        <>
          <div class="life-row">
            {FESTIVALS.map((f) => (
              <button
                type="button"
                class="btn"
                key={f}
                aria-pressed={festival === f}
                onClick={() => send(house, { kind: 'festival', festival: f })}
              >
                {PARTY[f]}
              </button>
            ))}
          </div>
          <p>เปลี่ยนเทศกาลเพื่อเปลี่ยนของตกแต่งและเริ่มนับกิจกรรมใหม่</p>
        </>
      ) : (
        <p>คนที่มีสิทธิ์แต่งบ้านเลือกเทศกาลได้</p>
      )}
      {festival !== 'off' && (
        <div class="life-feature">
          <div>
            <h4>{PLAY[festival]}ด้วยกัน</h4>
            <p>ทั้งบ้านเล่นไปแล้ว {party.count} ครั้ง</p>
          </div>
          <button
            type="button"
            class="btn primary"
            disabled={wait}
            onClick={() => send(house, { kind: 'celebrate', festival })}
          >
            {PLAY[festival]}
          </button>
        </div>
      )}
      {festival !== 'off' && <p>ทุกคนที่เปิดแผนที่เห็นพร้อมกัน ปิดเอฟเฟกต์ได้ที่เมนูอากาศ</p>}
    </>
  );
}

function AppliancePicture({ item }: { item: Appliance }) {
  const d = DECOR_BY_ID.get(FURNITURE[item][1]);
  return d ? <i aria-hidden="true" style={decorStyle(d, Math.max(1, Math.floor(52 / Math.max(d.w, d.h))))} /> : null;
}

function Furniture({ house, close }: Panel) {
  const ui = lifeControls(house);
  const item = ui.appliance.value;
  const { world, music } = ui;
  const [opened, open] = useState(false);
  const [brewing, brew] = useState(false);
  const [ready, serve] = useState(false);
  const { produce } = house.life.value;
  useEffect(() => {
    if (!brewing) return;
    const id = setTimeout(() => {
      brew(false);
      serve(true);
    }, 3000);
    return () => clearTimeout(id);
  }, [brewing]);
  return (
    <>
      <div class="life-row">
        {APPLIANCES.map((k) => (
          <button
            type="button"
            class="btn sm"
            key={k}
            aria-pressed={k === item}
            onClick={() => {
              ui.appliance.value = k;
            }}
          >
            {FURNITURE[k][0]}
          </button>
        ))}
      </div>
      <div class="life-feature">
        <AppliancePicture item={item} />
        <div>
          <h3>{FURNITURE[item][0]}</h3>
          {item === 'fridge' && (
            <button class="btn" type="button" aria-expanded={opened} onClick={() => open(!opened)}>
              {opened ? 'ปิดตู้เย็น' : 'เปิดตู้เย็น'}
            </button>
          )}
          {item === 'coffee' && (
            <button
              class="btn"
              type="button"
              disabled={brewing}
              onClick={() => {
                if (!ready) return brew(true);
                serve(false);
                house.send({ t: 'say', text: '☕ พักดื่มกาแฟ' });
                world?.say('☕ พักดื่มกาแฟ');
                world?.hold('coffee');
                close();
              }}
            >
              {brewing ? 'กำลังชง…' : ready ? 'ถือแก้วกาแฟเดิน' : 'ชงกาแฟ'}
            </button>
          )}
          {(item === 'tv' || item === 'jukebox') && music && (
            <>
              <p>{music.now()?.track.title ?? 'เลือกวิดีโอหรือเพลงให้ทั้งบ้านได้จากคิวเพลง'}</p>
              <button
                class="btn"
                type="button"
                onClick={() => {
                  if (houseDisplay.peek() === 'simple') chooseDisplay('map');
                  if (item === 'tv') music.listen(true);
                  music.panelOpen.value = true;
                  close();
                }}
              >
                {item === 'tv' ? 'ดูวิดีโอพร้อมเพื่อน' : 'เปิดคิวเพลง'}
              </button>
            </>
          )}
          {item === 'bed' && (
            <>
              <p>แตะเตียงบนแผนที่สองครั้งเพื่อนอน หรืองีบตรงที่ยืนอยู่</p>
              <button
                type="button"
                class="btn"
                onClick={() => {
                  world?.setPose('sleep');
                  close();
                }}
              >
                {world?.pose.value === 'sleep' ? 'ตื่น' : 'งีบตรงนี้'}
              </button>
            </>
          )}
        </div>
      </div>
      {item === 'fridge' && opened && (
        <div class="life-contents">
          <h4>ผักจากสวนของบ้าน</h4>
          {CROPS.map((c) => (
            <div key={c} class="life-line">
              <span>
                {CROP[c]} · {produce[c]}
              </span>
              <button
                type="button"
                class="btn sm"
                disabled={!produce[c]}
                aria-label={`หยิบ${CROP[c]}กิน`}
                onClick={() => {
                  send(house, { kind: 'snack', crop: c });
                  world?.hold(c);
                  close();
                }}
              >
                หยิบกิน
              </button>
            </div>
          ))}
        </div>
      )}
      <p>เปิดเมนูนี้ได้จากตู้เย็น เครื่องชงกาแฟ วิทยุ หรือทีวีบนแผนที่</p>
    </>
  );
}

function OutfitPreview({ slot, look }: { slot: OutfitSlot; look: Look }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const pid = ensurePerson(`closet-${slot}`, '', look);
    const draw = () => {
      const g = canvas.current?.getContext('2d');
      if (!g) return;
      const sprite = A.spriteAnim(pid, 'down', false, 0, false, 0);
      g.clearRect(0, 0, 28, 36);
      g.drawImage(sprite, Math.floor((28 - sprite.width) / 2), 36 - sprite.height);
    };
    draw();
    return A.onLz((p) => {
      if (p === pid) draw();
    });
  }, [look, slot]);
  return <canvas width={28} height={36} ref={canvas} />;
}

function Wardrobe({ house }: Panel) {
  const { outfits } = house.life.value;
  const [busy, setBusy] = useState(false);
  const self = me.value;
  if (!self) return null;
  const wear = async (look: Look) => {
    if (busy) return;
    setBusy(true);
    try {
      const saved = await api.saveMe(self.name, look);
      if (me.peek() !== self) return;
      me.value = saved;
      house.wake(Number.POSITIVE_INFINITY);
      toast('เปลี่ยนชุดแล้ว');
    } catch (e) {
      if (me.peek() === self) toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h3>ตู้เสื้อผ้าของฉัน</h3>
      <p>แต่งตัวที่เมนูตัวละคร เก็บได้ 5 ชุดต่อบ้าน มีแค่คุณที่เห็นตู้เสื้อผ้า เมื่อใส่ชุด โปรไฟล์ทุกบ้านจะเปลี่ยนตาม</p>
      {OUTFIT_SLOTS.map((slot) => {
        const look = outfits[slot];
        return (
          <div class="life-line" key={slot}>
            <div class="life-row">
              {look && <OutfitPreview look={look} slot={slot} />}
              <b>{CLOTHES[slot]}</b>
            </div>
            <div class="life-row">
              {look && (
                <button
                  type="button"
                  disabled={busy}
                  class="btn primary sm"
                  aria-label={`สวมชุด${CLOTHES[slot]}`}
                  onClick={() => void wear(look)}
                >
                  สวม
                </button>
              )}
              <button
                type="button"
                class="btn sm"
                disabled={busy}
                aria-label={(look ? 'บันทึกทับชุด' : 'บันทึกชุด') + CLOTHES[slot]}
                onClick={() => send(house, { kind: 'outfit', slot, look: self.look })}
              >
                {look ? 'บันทึกทับ' : 'บันทึกชุดนี้'}
              </button>
              {look && (
                <button
                  type="button"
                  class="btn sm"
                  disabled={busy}
                  aria-label={`ลบชุด${CLOTHES[slot]}`}
                  onClick={() => send(house, { kind: 'outfit', slot, look: null })}
                >
                  ลบ
                </button>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

/** The cabinet's round: a spark appears in one of nine holes for a moment, and each one tapped in time is a point. */
const HOLES = 9;
const SPARK_MS = 850;
function Arcade({ house, members }: Panel) {
  const best = house.life.value.arcade;
  const who = best && (members?.find((m) => m.uid === best.uid)?.name ?? 'เพื่อนในบ้าน');
  const [round, setRound] = useState<{ end: number; score: number; hole: number; shown: number } | null>(null);
  const [last, setLast] = useState<number | null>(null);
  const [left, setLeft] = useState(0);
  const [onNow, setOnNow] = useState(0);
  useEffect(() => {
    if (!round) return;
    const tick = setInterval(() => {
      const now = performance.now();
      if (now >= round.end) {
        clearInterval(tick);
        setLast(round.score);
        setRound(null);
        if (round.score > (house.life.peek().arcade?.score ?? 0)) send(house, { kind: 'arcade', score: round.score });
        return;
      }
      setLeft(Math.ceil((round.end - now) / 1000));
      // a new spark when the old one has gone (or was caught)
      if (round.hole < 0 || now - round.shown > SPARK_MS) {
        round.hole = Math.floor(Math.random() * HOLES);
        round.shown = now;
        setOnNow(round.hole);
      }
    }, 90);
    return () => clearInterval(tick);
  }, [round, house]);
  const start = () => {
    setLast(null);
    setLeft(Math.ceil(ARCADE_MS / 1000));
    setOnNow(-1);
    setRound({ end: performance.now() + ARCADE_MS, score: 0, hole: -1, shown: 0 });
  };
  const hit = (i: number) => {
    if (!round || round.hole !== i) return;
    round.score += 1;
    round.hole = -1;
    setOnNow(-1);
  };
  return (
    <>
      <h3>ตู้เกม</h3>
      <p>
        แตะประกายไฟที่โผล่ขึ้นมาให้ทัน ภายใน {ARCADE_MS / 1000} วินาที ·{' '}
        {best ? `คะแนนสูงสุดของบ้าน ${best.score} โดย ${who}` : 'ยังไม่มีคะแนนสูงสุดของบ้าน'}
      </p>
      <div class="life-plots arcade">
        {Array.from({ length: HOLES }, (_, i) => (
          <button
            type="button"
            key={i}
            disabled={!round}
            aria-label={onNow === i ? 'ประกายไฟ' : 'ช่องว่าง'}
            onPointerDown={() => hit(i)}
          >
            <b>{round && onNow === i ? '✦' : ''}</b>
          </button>
        ))}
      </div>
      {round ? (
        <p aria-live="polite">
          เหลือ {left} วินาที · {round.score} คะแนน
        </p>
      ) : (
        <>
          {last !== null && (
            <p aria-live="polite">
              ได้ {last} คะแนน{best && last >= best.score && last > 0 ? ' · เป็นคะแนนสูงสุดของบ้าน!' : ''}
            </p>
          )}
          <button type="button" class="btn primary" onClick={start}>
            {last === null ? 'เริ่มเล่น' : 'เล่นอีกครั้ง'}
          </button>
        </>
      )}
    </>
  );
}

const panes: Record<string, (props: Panel) => preact.JSX.Element | null> = {
  pet: Pet,
  garden: Garden,
  weather: Sky,
  festival: Celebrations,
  furniture: Furniture,
  arcade: Arcade,
  wardrobe: Wardrobe,
};
export function LifeActivities({ house, tab, close, members }: Panel & { tab: string }) {
  const Active = panes[tab];
  return Active ? (
    <fieldset class="life-pane" disabled={house.status.value !== 'open'}>
      <Active house={house} close={close} members={members} />
    </fieldset>
  ) : null;
}
