import {
  DEFAULT_LOOK,
  HAIR_STYLES,
  HAIRS,
  type LayeredLook,
  type Look,
  PATTERNS,
  SHIRTS,
  SKINS,
} from '@tangwong/protocol';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as A from '../art/art.js';
import { api, errorText } from '../lib/api';
import { me, toast } from '../lib/store';
import { ensurePerson } from '../world/people';
import { LzEditor, randomLz } from './LzEditor';

const STYLE_NAMES: Record<string, string> = {
  short: 'สั้น',
  long: 'ยาว',
  bob: 'บ็อบ',
  bun: 'มวย',
  spiky: 'ตั้ง',
  bald: 'เกรียน',
};
const PATTERN_NAMES: Record<string, string> = { none: 'เรียบ', stripe: 'ลายทาง', flower: 'ลายดอก' };

function randomLook(): Look {
  const r = (n: number) => Math.floor(Math.random() * n);
  return {
    skin: r(SKINS.length),
    hair: r(HAIRS.length),
    style: HAIR_STYLES[r(HAIR_STYLES.length)]!,
    shirt: r(SHIRTS.length),
    pattern: PATTERNS[r(PATTERNS.length)]!,
  };
}

function Preview({ look, name }: { look: Look; name: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const pid = ensurePerson('preview', name || 'คุณ', look);
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const paint = (now: number) => {
      g.clearRect(0, 0, cv.width, cv.height);
      (['down', 'left', 'up', 'right'] as const).forEach((d, i) => {
        // layered people walk on the spot; the chibi stands still
        g.drawImage(A.spriteAnim(pid, d, !!look.lz, now / 75, false, now), 6 + i * 22, 4);
      });
    };
    paint(0);
    if (!look.lz) return;
    let raf = 0;
    const loop = (t: number) => {
      paint(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [look, name]);
  return <canvas ref={ref} class="look-preview" width={94} height={32} aria-label="ตัวอย่างตัวละคร" />;
}

function Swatches(props: { label: string; colors: readonly string[]; value: number; onPick: (i: number) => void }) {
  return (
    <fieldset class="swatches">
      <legend>{props.label}</legend>
      {props.colors.map((c, i) => (
        <button
          type="button"
          key={c}
          style={{ '--c': c }}
          aria-pressed={props.value === i}
          aria-label={`${props.label} ${i + 1}`}
          onClick={() => props.onPick(i)}
        />
      ))}
    </fieldset>
  );
}

function Chips<T extends string>(props: {
  label: string;
  options: readonly T[];
  names: Record<string, string>;
  value: T;
  onPick: (v: T) => void;
}) {
  return (
    <fieldset class="chipset">
      <legend>{props.label}</legend>
      {props.options.map((o) => (
        <button type="button" key={o} aria-pressed={props.value === o} onClick={() => props.onPick(o)}>
          {props.names[o]}
        </button>
      ))}
    </fieldset>
  );
}

/**
 * Create or edit the guest profile: a display name and a pixel look.
 * First visit asks for the name only (the look is random and can be re-rolled); the detailed options
 * open on request, and always when editing an existing profile.
 */
export function ProfileForm({ onDone, title }: { onDone?: () => void; title: string }) {
  const cur = me.value;
  const [name, setName] = useState(cur?.name ?? '');
  const [look, setLook] = useState<Look>(cur?.look ?? randomLook());
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState(!!cur);
  const set = (patch: Partial<Look>) => setLook({ ...look, ...patch });
  // the last layered choice, so flipping to "แบบเดิม" and back does not lose it
  const [lastLz, setLastLz] = useState<LayeredLook>(cur?.look.lz ?? randomLz());
  const lz = look.lz;
  const setLz = (patch: Partial<LayeredLook>) => {
    if (!lz) return;
    const next = { ...lz, ...patch };
    setLastLz(next);
    setLook({ ...look, lz: next });
  };
  const useNew = (on: boolean) => {
    if (on) setLook({ ...look, lz: lastLz });
    else {
      const { lz: _drop, ...old } = look;
      setLook(old);
    }
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return toast('ใส่ชื่อที่เพื่อนเรียกก่อนนะ');
    setBusy(true);
    try {
      me.value = await api.saveMe(name.trim(), look);
      onDone?.();
    } catch (err) {
      toast(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="profile px" onSubmit={submit}>
      <h2>{title}</h2>
      <label class="field">
        ชื่อที่เพื่อนเรียก
        <input
          value={name}
          maxLength={24}
          autoComplete="nickname"
          placeholder="เช่น ต้น แพรว ลุงชาญ"
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
          required
        />
      </label>
      <fieldset class="chipset lz-mode">
        <legend>แบบตัวละคร</legend>
        <button type="button" aria-pressed={!!lz} onClick={() => useNew(true)}>
          ตัวละครแบบใหม่
        </button>
        <button type="button" aria-pressed={!lz} onClick={() => useNew(false)}>
          แบบเดิม
        </button>
      </fieldset>
      {lz ? (
        <LzEditor
          lz={lz}
          onChange={setLz}
          onRandom={(n) => {
            setLastLz(n);
            setLook({ ...look, lz: n });
          }}
        />
      ) : (
        <div class="look-row">
          <Preview look={look} name={name} />
          <div class="look-acts">
            <button type="button" class="btn sm" onClick={() => setLook(randomLook())}>
              สุ่มหน้าตา
            </button>
            {!custom && (
              <button type="button" class="btn sm ghost" aria-expanded={false} onClick={() => setCustom(true)}>
                แต่งเอง
              </button>
            )}
          </div>
        </div>
      )}
      <p class="fine lz-credit">ภาพตัวละคร: LimeZu (limezu.itch.io)</p>
      {!lz && custom && (
        <>
          <Swatches label="สีผิว" colors={SKINS} value={look.skin} onPick={(skin) => set({ skin })} />
          <Swatches label="สีผม" colors={HAIRS} value={look.hair} onPick={(hair) => set({ hair })} />
          <Chips
            label="ทรงผม"
            options={HAIR_STYLES}
            names={STYLE_NAMES}
            value={look.style}
            onPick={(style) => set({ style })}
          />
          <Swatches label="สีเสื้อ" colors={SHIRTS} value={look.shirt} onPick={(shirt) => set({ shirt })} />
          <Chips
            label="ลายเสื้อ"
            options={PATTERNS}
            names={PATTERN_NAMES}
            value={look.pattern}
            onPick={(pattern) => set({ pattern })}
          />
        </>
      )}
      <button class="btn primary lg" type="submit" disabled={busy}>
        {cur ? 'บันทึก' : 'เข้าบ้าน'}
      </button>
      {!cur && (
        <p class="fine">
          ไม่ต้องสมัครสมาชิก ระบบจำคุณไว้ในเบราว์เซอร์นี้ (คุกกี้) แต่งตัวละครทีหลังได้ที่ "แก้โปรไฟล์" · ชิปในเกมไม่มีมูลค่าเป็นเงิน
        </p>
      )}
    </form>
  );
}

export { DEFAULT_LOOK };
