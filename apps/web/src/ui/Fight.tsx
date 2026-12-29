import {
  FIGHT_GUARD_MS,
  FIGHT_GUARD_REST_MS,
  FIGHT_ITEM_IDS,
  FIGHT_ITEMS,
  type FightItemId,
  type FightShopCat,
  fightPrice,
  type HouseFight,
  isWorn,
} from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import * as A from '../art/art.js';
import { ITEM_PICS, PACK_ITEMS, packUrl } from '../art/fight-items';
import { api, errorText } from '../lib/api';
import { dndOn } from '../lib/dnd';
import type { HouseSession } from '../lib/house';
import { t } from '../lib/i18n';
import { toast } from '../lib/store';
import '../styles/fight.css';
import type { World } from '../world/engine';
import { Icon } from './common';

/** What the switch says under its name: where I can fight, or why it is paused. */
export function fightNote(house: HouseFight | undefined, dnd: boolean): string {
  if (dnd) return t('พักไว้จนกว่าจะปิดห้ามรบกวน', 'Paused until Do not disturb is off');
  const { meet, work } = house ?? {};
  if (meet && work) return t('ตีและโดนตีได้ทั้งบ้าน', 'Hit and be hit anywhere in the house');
  if (meet) return t('ตีและโดนตีได้ ยกเว้นห้องทำงาน', 'Hit and be hit, except in work rooms');
  if (work) return t('ตีและโดนตีได้ ยกเว้นห้องประชุม', 'Hit and be hit, except in meeting rooms');
  return t('ตีและโดนตีได้ ยกเว้นห้องประชุมและห้องทำงาน', 'Hit and be hit, except in meeting and work rooms');
}

/** My own switch in the status menu, under "ห้ามรบกวน". Gone while the house has fighting off. */
export function FightSwitch({ house }: { house: HouseSession }) {
  const rules = house.house.value?.fight;
  if (rules?.off) return null;
  const on = !!house.fightMe.value;
  return (
    <button
      type="button"
      class="sp-row"
      role="switch"
      aria-checked={on}
      aria-label={t('เปิดโหมดต่อสู้', 'Fight mode')}
      onClick={() => house.send({ t: 'fight.set', on: !on })}
    >
      <span class="sp-ic">
        <Icon name="pillow" />
      </span>
      <span class="sp-t">
        {t('เปิดโหมดต่อสู้', 'Fight mode')}
        <small>{fightNote(rules, dndOn())}</small>
      </span>
      <span class="sp-sw" aria-hidden="true" />
    </button>
  );
}

/** The hit button: there only when I can hit, and counting down while I lie on the ground. */
export function FightButton({ world }: { world: World | null }) {
  const down = world?.fightDown.value ?? 0;
  if (!world || (!down && !world.canHit.value)) return null;
  return (
    <button
      type="button"
      class="fight-hit px"
      disabled={!!down}
      // a finger hits as it lands, also while the other one holds the joystick; the keyboard comes as a click
      onPointerDown={(e) => {
        e.preventDefault();
        world.hit();
      }}
      onClick={(e) => {
        if (!e.detail) world.hit();
      }}
    >
      {down ? (
        <>
          <b>{down}</b>
          <span>{t('กำลังลุก', 'Getting up')}</span>
        </>
      ) : (
        <>
          <Icon name="hand" />
          <span>{ACT[world.held]}</span>
          <kbd>F</kbd>
        </>
      )}
    </button>
  );
}

/** "ต่อสู้" in the house settings, for the owner and co-owners. */
export function FightSettings(p: { rules: HouseFight | undefined; houseId: string; online: boolean }) {
  const [busy, setBusy] = useState(false);
  const set = async (change: { on?: boolean; meet?: boolean; work?: boolean }) => {
    if (busy) return;
    setBusy(true);
    try {
      await api.setHouseFight(p.houseId, change);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const on = !p.rules?.off;
  const room = (on: boolean) =>
    on ? t('ตีกันในห้องนี้ได้', 'Fighting is allowed here') : t('ตีกันในห้องนี้ไม่ได้', 'No fighting here');
  const rows = [
    {
      key: 'on',
      name: t('ให้ตีกันเล่นในบ้านนี้', 'Allow play fighting in this house'),
      note: on
        ? t('แต่ละคนยังต้องเปิดโหมดต่อสู้ของตัวเอง', 'Each person still switches their own fight mode on')
        : t('ปิดแล้วไม่มีใครตีใครได้', 'Nobody can hit anybody'),
      checked: on,
      change: { on: !on },
      locked: false,
    },
    {
      key: 'meet',
      name: t('ห้องประชุม', 'Meeting rooms'),
      note: room(!!p.rules?.meet),
      checked: !!p.rules?.meet,
      change: { meet: !p.rules?.meet },
      locked: !on,
    },
    {
      key: 'work',
      name: t('ห้องทำงาน', 'Work rooms'),
      note: room(!!p.rules?.work),
      checked: !!p.rules?.work,
      change: { work: !p.rules?.work },
      locked: !on,
    },
  ];
  return (
    <div class="fight-set">
      <h3>{t('ต่อสู้', 'Fighting')}</h3>
      <div class="fight-rows">
        {rows.map((r) => (
          <button
            key={r.key}
            type="button"
            role="switch"
            aria-checked={r.checked}
            aria-label={r.name}
            disabled={busy || !p.online || r.locked}
            onClick={() => void set(r.change)}
          >
            <span>
              {r.name}
              <small>{r.note}</small>
            </span>
            <i aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}

/** What the hit button says for the thing in hand. */
const ACT: Record<FightItemId, string> = {
  hand: t('ต่อย', 'Punch'),
  pillow: t('ตี', 'Hit'),
  mallet: t('ทุบ', 'Smash'),
  bat: t('หวด', 'Swing'),
  knife: t('แทง', 'Stab'),
  pan: t('ฟาด', 'Whack'),
  fish: t('ฟาด', 'Whack'),
  popper: t('ยิง', 'Shoot'),
  balloon: t('ปา', 'Throw'),
  flour: t('โยน', 'Toss'),
  wgun: t('ฉีด', 'Squirt'),
  gun: t('ยิง', 'Shoot'),
  helmet: t('สวมอยู่', 'Worn'),
  shield: t('สวมอยู่', 'Worn'),
  potion: t('ดื่ม', 'Drink'),
  speed: t('ใส่วิ่ง', 'Run'),
};

export function ItemIcon({ id }: { id: FightItemId }) {
  if (PACK_ITEMS.has(id))
    return (
      <span class="item-ic" aria-hidden="true">
        <img src={packUrl(id)} alt="" />
      </span>
    );
  const pic = ITEM_PICS[id];
  return <span class="item-ic" aria-hidden="true" dangerouslySetInnerHTML={{ __html: A.svgRows(pic.rows, pic.pal) }} />;
}

const usesLeft = (house: HouseSession, id: FightItemId) => house.fightBag.value.left[id] ?? 0;

/** The three slots (bare hands and two things), the shop at hand, and the guard button: only while my fight mode is on. */
export function FightSlots({ world, house }: { world: World | null; house: HouseSession }) {
  if (!world || !house.fightMe.value || house.house.value?.fight?.off) return null;
  const bag = house.fightBag.value;
  const guard = <GuardButton world={world} house={house} />;
  return (
    <>
      {guard}
      {world.nearShop.value && !world.shopOpen.value && (
        <button type="button" class="fight-shop-hint px" onClick={() => world.openShop('stall')}>
          <Icon name="shop" />
          <span>{t('ร้านค้า ลด 20%', 'Shop, 20% off')}</span>
          <kbd>E</kbd>
        </button>
      )}
      <div class="fight-slots" role="toolbar" aria-label={t('ช่องของ', 'Item slots')}>
        <button
          type="button"
          class="slot get"
          aria-label={t('ร้านค้า', 'Shop')}
          title={t('ร้านค้า (B)', 'Shop (B)')}
          onClick={() => world.openShop(world.shopOpen.value ? '' : 'quick')}
        >
          <u>B</u>
          <Icon name="shop" />
        </button>
        {[0, 1, 2].map((i) => {
          const id = i === 0 ? ('hand' as const) : bag.slots[i - 1];
          const left = id && id !== 'hand' ? usesLeft(house, id) : 0;
          return (
            <button
              type="button"
              key={i}
              class={`slot ${id ? '' : 'emp'} ${bag.sel === i ? 'cur' : ''}`}
              aria-label={
                id ? `${FIGHT_ITEMS[id].th}${left ? ` ${t('เหลือ', 'left')} ${left}` : ''}` : t('ช่องว่าง', 'Empty slot')
              }
              aria-pressed={bag.sel === i}
              onClick={() => house.send({ t: 'fight.slot', i })}
            >
              <u>{i + 1}</u>
              {id && <ItemIcon id={id} />}
              {id && id !== 'hand' && <em class={left <= 5 ? 'low' : ''}>{left}</em>}
            </button>
          );
        })}
      </div>
    </>
  );
}

/** The guard button: held down; a ring shows what is left of the guard, or counts the rest down. */
function GuardButton({ world, house }: { world: World; house: HouseSession }) {
  const [, tick] = useState(0);
  const x = house.fightMeX.value;
  const now = Date.now();
  const on = (x?.guardUntil ?? 0) > now;
  const wait = !on && (x?.restUntil ?? 0) > now;
  // redraw until the guard and its rest are over; keyed on the times themselves so a new guard always restarts it
  const end = Math.max(x?.guardUntil ?? 0, x?.restUntil ?? 0);
  useEffect(() => {
    if (end <= Date.now()) return;
    const id = setInterval(() => {
      tick((n) => n + 1);
      if (Date.now() > end) clearInterval(id);
    }, 80);
    return () => clearInterval(id);
  }, [end]);
  const frac = on
    ? Math.max(0, ((x?.guardUntil ?? 0) - now) / FIGHT_GUARD_MS)
    : wait
      ? Math.max(0, ((x?.restUntil ?? 0) - now) / FIGHT_GUARD_REST_MS)
      : 0;
  const down = !!world.fightDown.value || !world.canHit.value;
  return (
    <button
      type="button"
      class={`fight-guard px ${on ? 'on' : ''} ${wait ? 'wait' : ''}`}
      aria-disabled={wait}
      aria-pressed={on}
      aria-label={t('ป้องกัน', 'Guard')}
      disabled={down}
      // held, not clicked: a finger keeps it as long as it stays down, a long press must not open a menu
      onPointerDown={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        world.guard(true);
      }}
      onPointerUp={() => world.guard(false)}
      onPointerCancel={() => world.guard(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span class="gring" aria-hidden="true">
        <svg class="rg" viewBox="0 0 36 36" aria-hidden="true">
          <circle cx="18" cy="18" r="16" pathLength="100" stroke="currentColor" opacity=".25" />
          <circle
            cx="18"
            cy="18"
            r="16"
            pathLength="100"
            stroke="currentColor"
            stroke-dasharray="100"
            stroke-dashoffset={100 - 100 * frac}
          />
        </svg>
        {wait ? <b>{Math.ceil(((x?.restUntil ?? 0) - now) / 1000)}</b> : <Icon name="shield" />}
      </span>
      <span class="lb">
        {wait
          ? `${t('พัก', 'Rest')} ${(Math.max(0, (x?.restUntil ?? 0) - now) / 1000).toFixed(1)}`
          : t('ป้องกัน', 'Guard')}
      </span>
      <kbd>G</kbd>
      {(on || wait) && <i class="gbar" style={{ width: `${Math.round(frac * 100)}%` }} aria-hidden="true" />}
    </button>
  );
}

const CATS: [FightShopCat, string, string][] = [
  ['only', t('ของพิเศษ', 'Specials'), 'star'],
  ['near', t('ระยะใกล้', 'Close'), 'pillow'],
  ['far', t('ระยะไกล', 'Far'), 'target'],
  ['safe', t('ป้องกัน', 'Safety'), 'shield'],
  ['use', t('ใช้แล้วหมด', 'Use once'), 'sparkle'],
];

const detail = (id: FightItemId): string => {
  const it = FIGHT_ITEMS[id];
  if (it.kind === 'worn')
    return id === 'helmet'
      ? t('ลดพลังที่เสีย 20% ทุกด้าน', 'Saves 20% from every side')
      : t('ลดพลังที่เสีย 50% เมื่อโดนด้านหน้า', 'Saves 50% from the front');
  if (it.boost) return t(`วิ่งเร็วขึ้น ${it.boost / 1000} วินาที`, `Run faster for ${it.boost / 1000} s`);
  if (it.kind === 'use') return t(`เพิ่มพลัง ${it.heal}`, `Gives ${it.heal} power`);
  const reach =
    it.kind === 'far'
      ? t(`ระยะไกล ${Math.round(it.range / 50)} ช่อง`, `${Math.round(it.range / 50)} tiles away`)
      : t('ระยะใกล้', 'Close');
  return `${reach}, ${t('พลังลด', 'power')} ${it.dmg}`;
};

const buyError = (e: string | null): string =>
  e === 'chips'
    ? t('ชิปไม่พอ', 'Not enough chips')
    : e === 'far'
      ? t('เดินไปที่ร้านก่อน', 'Walk up to the shop first')
      : e
        ? t('ซื้อไม่ได้ ลองอีกครั้ง', 'Could not buy, try again')
        : '';

/** The shop: at a shop piece in the house (20% off, special items) or from the button (full price). */
export function ShopWindow({ world, house }: { world: World | null; house: HouseSession }) {
  const at = world?.shopOpen.value;
  const [cat, setCat] = useState<FightShopCat>('near');
  const [chips, setChips] = useState<number | null>(null);
  useEffect(() => {
    if (!at) return;
    if (at === 'quick') setCat((current) => (current === 'only' ? 'near' : current));
    let active = true;
    const before = house.fightChips.peek();
    void api
      .bank(house.id)
      .then((b) => {
        if (active && house.fightChips.peek() === before) setChips(b.balance);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [at, house]);
  useEffect(() => {
    if (house.fightChips.value !== null) setChips(house.fightChips.value);
  }, [house.fightChips.value]);
  useEffect(() => {
    if (!at) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') world?.openShop('');
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [at]);
  if (!world || !at || !house.fightMe.value || house.house.value?.fight?.off) return null;
  const bag = house.fightBag.value;
  const items = FIGHT_ITEM_IDS.filter((id) => FIGHT_ITEMS[id].cat === cat && fightPrice(id, at) !== null);
  const cats = CATS.filter(([c]) => at === 'stall' || c !== 'only');
  const err = buyError(house.fightBuyError.value);
  return (
    <div class="fshop-scrim">
      <div class="fshop" role="dialog" aria-label={t('ร้านค้า', 'Shop')}>
        <header>
          <div>
            <h3>{at === 'stall' ? t('ร้านค้าในบ้าน', 'House shop') : t('ร้านค้า', 'Shop')}</h3>
            <small>
              {chips === null
                ? ''
                : t(`คุณมี ${chips.toLocaleString('en-US')} ชิป`, `You have ${chips.toLocaleString('en-US')} chips`)}
            </small>
          </div>
          {at === 'stall' && <span class="sale">{t('ลด 20%', '20% off')}</span>}
          <button type="button" class="x" aria-label={t('ปิด', 'Close')} onClick={() => world.openShop('')}>
            <Icon name="close" />
          </button>
        </header>
        <div class="fshop-b">
          <div class="cats" role="tablist" aria-orientation="vertical">
            {cats.map(([c, label, ic]) => (
              <button type="button" key={c} role="tab" aria-selected={cat === c} class="cat" onClick={() => setCat(c)}>
                <Icon name={ic} />
                <span>{label}</span>
                <em>
                  {FIGHT_ITEM_IDS.filter((id) => FIGHT_ITEMS[id].cat === c && fightPrice(id, at) !== null).length}
                </em>
              </button>
            ))}
          </div>
          <div class="goods">
            {items.map((id) => {
              const it = FIGHT_ITEMS[id];
              const price = fightPrice(id, at) ?? 0;
              const have = bag.left[id] ?? 0;
              const held = bag.slots.includes(id);
              const worn = isWorn(id);
              const full = have >= it.uses;
              const poor = chips !== null && chips < price;
              return (
                <div class={`good ${have ? 'own' : ''}`} key={id}>
                  <ItemIcon id={id} />
                  <b>{it.th}</b>
                  <small>{detail(id)}</small>
                  <small>
                    {t('ใช้ได้', 'Uses')} {it.uses} {t('ครั้ง', 'times')}
                  </small>
                  {it.cat === 'only' ? (
                    <span class="tagl">{t('มีเฉพาะร้านนี้', 'Only here')}</span>
                  ) : at === 'stall' ? (
                    <span class="tagl">{t(`ปกติ ${it.price} ชิป`, `Usually ${it.price} chips`)}</span>
                  ) : null}
                  <div class="acts">
                    {have > 0 && !held && !worn && (
                      <button type="button" class="btn" onClick={() => house.send({ t: 'fight.equip', item: id })}>
                        {t('ใส่ช่อง', 'Put in slot')} ({have})
                      </button>
                    )}
                    <button
                      type="button"
                      class={`btn ${full || poor ? '' : 'pri'}`}
                      disabled={full || poor}
                      onClick={() => {
                        const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
                        house.send({ t: 'fight.buy', item: id, at, key });
                        if (at === 'stall') world?.bought();
                      }}
                    >
                      {full
                        ? t('เต็มแล้ว', 'Full')
                        : poor
                          ? t(`${price} ชิป ไม่พอ`, `${price} chips, not enough`)
                          : have
                            ? t(`เติม ${price} ชิป`, `Refill ${price} chips`)
                            : t(`ซื้อ ${price} ชิป`, `Buy ${price} chips`)}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {err && (
          <p class="err" role="status">
            {err}
          </p>
        )}
        {at === 'quick' && (
          <p class="note2">
            {t(
              'ร้านค้าในบ้านลด 20% และมีของพิเศษ 3 ชิ้น',
              'The shop piece in the house is 20% cheaper and has 3 special items',
            )}
          </p>
        )}
      </div>
    </div>
  );
}
