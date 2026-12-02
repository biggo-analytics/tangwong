// Mock-up of voice indicators, a mic button and a table-only chat for the หาสายลับ screen (spy-talk-pilot.html).
// Fake data, nothing is sent anywhere. The real spy.css / app.css classes are reused.
import { render } from 'preact';
import { useState } from 'preact/hooks';
import { Head, Px } from '../games/spy/cards';
import { Icon } from '../ui/common';
import '../styles/spy.css';

type Voice = 'idle' | 'talk' | 'muted';
type Pl = { name: string; score: number; me?: boolean; bot?: 'easy' | 'bold' | 'hard'; voice: Voice };

const PLACES = [
  'สนามบิน',
  'โรงพยาบาล',
  'ร้านกาแฟ',
  'โรงเรียน',
  'ห้องสมุด',
  'วัด',
  'ตลาดน้ำ',
  'ชายหาด',
  'โรงหนัง',
  'สวนสัตว์',
  'ฟาร์ม',
  'เรือสำราญ',
];
const CROSSED = new Set(['วัด', 'ฟาร์ม', 'เรือสำราญ']);

const MSGS: { who: string; me?: boolean; text: string }[] = [
  { who: 'แพร', text: 'ที่นี่ต้องเอาบัตรไปด้วยไหม' },
  { who: 'ต้น', text: 'ไม่แน่ใจ แต่คนเยอะมากเลย' },
  { who: 'คุณ', me: true, text: 'ผมว่าเสียงดังนะ ใครเคยไปบ้าง' },
  { who: 'มีน', text: 'ต้นตอบเลี่ยงอยู่นะ 555' },
  { who: 'ต้น', text: 'ไม่ได้เลี่ยง! ถามกลับบ้างสิ' },
];

function Chips({ players }: { players: Pl[] }) {
  return (
    <ul class="spy-chips" aria-label="ผู้เล่น">
      {players.map((p, i) => (
        <li
          class={`spy-chip${p.me ? ' me' : ''}${p.voice === 'talk' ? ' talking' : ''}${p.voice === 'muted' ? ' muted' : ''}`}
          key={p.name}
          data-seat={i}
          aria-label={p.voice === 'talk' ? `${p.name} กำลังพูด` : p.voice === 'muted' ? `${p.name} ปิดไมค์` : p.name}
        >
          <Head look={undefined} bot={p.bot ?? null} />
          <span class="spy-nm">
            {p.name}
            {p.me ? ' (คุณ)' : ''}
          </span>
          <em class="spy-sc">{p.score} แต้ม</em>
          <span class="spy-vo" aria-hidden="true">
            <Icon name={p.voice === 'muted' ? 'micOff' : 'speaker'} />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Chat({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const last = MSGS[MSGS.length - 1]!;
  return (
    <aside class="spy-chat" data-open={open ? 'true' : 'false'} aria-label="แชทในวง">
      <div class="spy-ch">
        <Icon name="chat" />
        <b>แชทในวง</b>
        <span class="spy-only">เห็นเฉพาะคนในวงนี้</span>
        <span class="spy-last">
          {last.who}: {last.text}
        </span>
        {!open && <em class="spy-new">2</em>}
        <button type="button" class="spy-fold-btn" aria-expanded={open} onClick={onToggle}>
          {open ? 'ย่อ ▾' : 'เปิด ▴'}
        </button>
      </div>
      <ul class="spy-log">
        <li class="spy-sys">รอบที่ 2 เริ่มแล้ว</li>
        {MSGS.map((m) => (
          <li class={`spy-msg${m.me ? ' me' : ''}`} key={m.text}>
            <small>{m.who}</small>
            {m.text}
          </li>
        ))}
      </ul>
      <form class="spy-in" onSubmit={(e) => e.preventDefault()}>
        <input type="text" placeholder="พิมพ์คุยในวง…" maxLength={200} aria-label="พิมพ์ข้อความ" />
        <button type="submit" class="spy-btn primary sm">
          ส่ง
        </button>
      </form>
    </aside>
  );
}

function Screen({
  kind,
  chat0,
  mic0,
  players,
}: {
  kind: 'desk' | 'phone';
  chat0: boolean;
  mic0: boolean;
  players: Pl[];
}) {
  const [chatOpen, setChatOpen] = useState(chat0);
  const [mic, setMic] = useState(mic0);
  const pl = players.map((p) => (p.me ? { ...p, voice: (mic ? p.voice : 'muted') as Voice } : p));
  return (
    <section class="tview spy-view has-chat" data-chat={chatOpen ? 'open' : 'closed'} aria-label="วงหาสายลับ">
      <header class="t-head">
        <button type="button" class="btn sm">
          <Icon name="back" />
          กลับเข้าบ้าน
        </button>
        <div class="t-title">
          <h2>วงหาสายลับ</h2>
          <p>รอบที่ 2 · 30 สถานที่ · คุยกันด้วยเสียงหรือแชท</p>
        </div>
        <div class="t-tools">
          <button
            type="button"
            class={`spy-mic${mic && pl.find((p) => p.me)?.voice === 'talk' ? ' hearing' : ''}`}
            aria-pressed={mic}
            aria-label={mic ? 'ไมค์เปิด' : 'ไมค์ปิด'}
            onClick={() => setMic(!mic)}
          >
            <Icon name={mic ? 'mic' : 'micOff'} />
            <span class="spy-ml">{mic ? 'ไมค์เปิด' : 'ไมค์ปิด'}</span>
          </button>
          <span class="spy-timer" role="timer" aria-label="เวลาที่เหลือ">
            <Px name="clock" />
            5:42
          </span>
          <button type="button" class="icon-btn" aria-label="กติกาวง">
            <Icon name="gear" />
          </button>
        </div>
      </header>
      <div class="spy-main">
        <div class="spy-col">
          <Chips players={pl} />
          <section class="spy-mycard" data-open="false">
            <button type="button" class="spy-fold" aria-expanded="false">
              <span class="spy-ft">
                <Px name="card" />
                การ์ดของคุณ
              </span>
              <span class="spy-fs">ร้านกาแฟ · บาริสต้า</span>
              <span class="spy-car" aria-hidden="true">
                ▾
              </span>
            </button>
          </section>
          <section class="spy-notes" aria-label="สถานที่ที่เป็นไปได้">
            <div class="spy-nh">
              <b>สถานที่ที่เป็นไปได้ ({PLACES.length})</b>
              <small>แตะเพื่อขีดฆ่า (โน้ตส่วนตัว)</small>
            </div>
            <div class="spy-locs">
              {PLACES.slice(0, kind === 'phone' ? 8 : 12).map((id) => (
                <button type="button" key={id} class={`spy-loc${CROSSED.has(id) ? ' crossed' : ''}`}>
                  {id}
                </button>
              ))}
            </div>
          </section>
          <footer class="spy-foot">
            <span class="spy-hint">ลงคะแนนเมื่อมั่นใจว่าใครคือสายลับ</span>
            <button type="button" class="spy-btn accuse">
              <Px name="ballot" />
              กล่าวหา
            </button>
          </footer>
        </div>
      </div>
      <Chat open={chatOpen} onToggle={() => setChatOpen(!chatOpen)} />
    </section>
  );
}

const DESK: Pl[] = [
  { name: 'ฟ้า', score: 3, me: true, voice: 'idle' },
  { name: 'แพร', score: 5, voice: 'talk', bot: 'bold' },
  { name: 'ต้น', score: 2, voice: 'talk', bot: 'easy' },
  { name: 'มีน', score: 4, voice: 'muted', bot: 'hard' },
  { name: 'ปอ', score: 1, voice: 'idle', bot: 'bold' },
  { name: 'โอ๊ต', score: 0, voice: 'idle', bot: 'easy' },
];
const PHONE: Pl[] = [
  { name: 'ฟ้า', score: 3, me: true, voice: 'talk' },
  { name: 'แพร', score: 5, voice: 'idle', bot: 'bold' },
  { name: 'ต้น', score: 2, voice: 'idle', bot: 'easy' },
  { name: 'มีน', score: 4, voice: 'muted', bot: 'hard' },
  { name: 'ปอ', score: 1, voice: 'idle', bot: 'bold' },
];

const STATES: [string, Pl[]][] = [
  ['ปกติ (เงียบ)', [{ name: 'แพร', score: 5, voice: 'idle', bot: 'bold' }]],
  ['คนเดียวพูด', [{ name: 'แพร', score: 5, voice: 'talk', bot: 'bold' }]],
  [
    'สองคนพูดพร้อมกัน',
    [
      { name: 'แพร', score: 5, voice: 'talk', bot: 'bold' },
      { name: 'ต้น', score: 2, voice: 'talk', bot: 'easy' },
    ],
  ],
  ['ผมกำลังพูด', [{ name: 'ฟ้า', score: 3, me: true, voice: 'talk' }]],
  ['ปิดไมค์', [{ name: 'มีน', score: 4, voice: 'muted', bot: 'hard' }]],
];

function Page() {
  const q = new URLSearchParams(location.search);
  const frame = q.get('frame');
  if (frame) {
    document.body.classList.add('stp-frame');
    document.body.classList.remove('stp-page');
    return (
      <Screen
        kind={frame === 'phone' ? 'phone' : 'desk'}
        chat0={q.get('chat') !== 'closed'}
        mic0={q.get('mic') !== 'off'}
        players={frame === 'phone' ? PHONE : DESK}
      />
    );
  }
  return (
    <>
      <h1>หาสายลับ: เห็นว่าใครพูด, ปุ่มไมค์, แชทในวง (mockup)</h1>
      <p class="lead">
        ข้อมูลปลอมทั้งหมด ใช้ class จริงของ spy.css / app.css. ก = วงเรืองสีเขียว + ไอคอนลำโพงบนชิปผู้เล่น (ปิดไมค์ = ไอคอนไมค์ขีดฆ่า) ข =
        ปุ่มไมค์ข้างนาฬิกา ค = แชทเฉพาะคนในวง คอลัมน์ขวาบนจอกว้าง และแถบล่างย่อได้บนมือถือ. กดปุ่มไมค์และปุ่มย่อ/เปิดแชทในกรอบเพื่อลองได้
      </p>
      <h2>ก: สถานะบนชิปผู้เล่น</h2>
      <div class="stp-strip">
        {STATES.map(([cap, ps]) => (
          <figure key={cap}>
            <Chips players={ps} />
            <figcaption>{cap}</figcaption>
          </figure>
        ))}
      </div>
      <h2>จอเดสก์ท็อป 1280 กว้าง: ก + ข + ค ครบ</h2>
      <iframe class="stp-frame" title="desktop" src="?frame=desk" width="1280" height="720" />
      <h2>มือถือ 390 กว้าง</h2>
      <div class="stp-row">
        <div class="fig">
          <b>แชทเปิด</b>
          <iframe class="stp-frame" title="phone open" src="?frame=phone&chat=open" width="390" height="780" />
        </div>
        <div class="fig">
          <b>แชทย่อ (แถบล่าง มีเลขข้อความใหม่)</b>
          <iframe class="stp-frame" title="phone closed" src="?frame=phone&chat=closed" width="390" height="780" />
        </div>
        <div class="fig">
          <b>ปิดไมค์ (ปุ่มเป็นสีแดงอ่อน, ชิปของเราขึ้นไอคอนไมค์ขีดฆ่า)</b>
          <iframe
            class="stp-frame"
            title="phone muted"
            src="?frame=phone&chat=closed&mic=off"
            width="390"
            height="780"
          />
        </div>
      </div>
    </>
  );
}

render(<Page />, document.getElementById('root')!);
