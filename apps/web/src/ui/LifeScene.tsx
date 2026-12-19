import '../styles/life-scene.css';
import type { Weather } from '@tangwong/protocol';
import { useEffect, useLayoutEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import type { MusicPlayer } from '../lib/music';
import { toast } from '../lib/store';
import type { World } from '../world/engine';
import { lifeControls } from '../world/life-scene';
import { houseDisplay } from './ViewPicker';

const FestivalLayer = lazyOf(() => import('./FestivalLayer').then((m) => m.FestivalLayer), null);

/** Generated locally after an explicit opt-in. Only this tab hears it, never the outgoing voice track. */
export function ambience(weather: Weather) {
  const ctx = new AudioContext();
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 8, ctx.sampleRate);
  const noise = buffer.getChannelData(0);
  for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = weather === 'wind' ? 380 : 2800;
  const gain = ctx.createGain();
  gain.gain.value = weather === 'wind' ? 0.12 : 0.045;
  const gust = ctx.createOscillator();
  const range = ctx.createGain();
  gust.frequency.value = 0.15;
  range.gain.value = weather === 'wind' ? 260 : 620;
  gust.connect(range).connect(filter.frequency);
  src.connect(filter).connect(gain).connect(ctx.destination);
  if (weather === 'storm') {
    // A second bass layer swells every 14 seconds, avoiding an interval while the page sleeps.
    const bass = ctx.createBiquadFilter();
    bass.type = 'lowpass';
    bass.frequency.value = 105;
    const rumble = ctx.createGain();
    rumble.gain.value = 0;
    const wave = ctx.createOscillator();
    const shape = ctx.createWaveShaper();
    shape.curve = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0.09, 0.48]);
    wave.frequency.value = 1 / 14;
    wave.connect(shape).connect(rumble.gain);
    src.connect(bass).connect(rumble).connect(ctx.destination);
    wave.start();
  }
  gust.start();
  src.start();
  const sync = () => {
    if (document.hidden) void ctx.suspend().catch(() => {});
    else void ctx.resume().catch(() => {});
  };
  document.addEventListener('visibilitychange', sync);
  sync();
  return () => {
    document.removeEventListener('visibilitychange', sync);
    void ctx.close().catch(() => {});
  };
}

export function LifeScene({
  house,
  world,
  music,
  openTab,
  quiet,
  covered,
}: {
  quiet?: boolean;
  covered?: boolean;
  house: HouseSession;
  world: World | null;
  music: MusicPlayer;
  openTab: (tab: string) => void;
}) {
  const controls = lifeControls(house);
  useLayoutEffect(() => {
    controls.world = world;
    controls.music = music;
    controls.open = openTab;
    return () => {
      controls.world = controls.music = controls.open = null;
    };
  }, [controls, world, music, openTab]);
  const { weather } = house.life.value;
  const sounds = controls.ambience.value;
  useEffect(() => {
    if (quiet || !sounds || weather === 'clear') return;
    try {
      return ambience(weather);
    } catch {
      controls.ambience.value = false;
      toast('อุปกรณ์นี้เปิดเสียงบรรยากาศไม่ได้');
    }
  }, [weather, sounds, controls, quiet]);

  if (!controls.effects.value || houseDisplay.value === 'simple') return null;
  const mode = house.house?.value?.festival?.mode;
  return (
    <>
      <SceneEffects house={house} quiet={quiet} />
      {!quiet && !covered && mode && mode !== 'off' && <FestivalLayer house={house} />}
    </>
  );
}

/** The same animated decoration in a compact preview and over the house map. */
export function SceneEffects({ house, quiet }: { house: HouseSession; quiet?: boolean }) {
  const { weather, party } = house.life.value;
  const festival = quiet ? 'off' : house.life.value.festival;
  // A late arrival sees decorations but does not replay a past festival action.
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    const remaining = party.at + 2700 - house.serverNow();
    if (remaining <= 0 || !party.at) {
      setBurst(0);
      return;
    }
    setBurst(party.at);
    const id = setTimeout(() => setBurst(0), Math.min(remaining, 2700));
    return () => clearTimeout(id);
  }, [party.at, house]);
  if (weather === 'clear' && festival === 'off') return null;
  return (
    <div aria-hidden="true" class="life-scene" data-weather={weather} data-festival={festival}>
      {weather !== 'clear' && <div class="ls-air" />}
      {festival !== 'off' && (
        <>
          <div class="ls-garland" />
          {burst > 0 && (
            <div class="ls-action" key={burst}>
              {Array.from({ length: 8 }, (_, i) => (
                <i key={i} style={{ '--ls-n': i }} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
