import { useRef, useState } from 'preact/hooks';
import { appDescription, t } from '../lib/i18n';
import { mode } from '../lib/store';
import { Icon } from './common';
import { DisplayOptions, LanguagePicker } from './DisplayOptions';
import { PrivacyLink } from './Privacy';
import { ProfileForm } from './Profile';
import { PublicLinks } from './PublicLinks';
import { SignInButtons, useSignInAvailable } from './SignIn';
import '../styles/landing.css';

function SpeechFeature() {
  const [draft, setDraft] = useState(false);
  const quote = t('พรุ่งนี้ส่งแบบบ้านให้ทีมดูกันนะ', 'Let’s share the house plans with the team tomorrow.');
  return (
    <article class="welcome-ai">
      <img width={192} height={96} src="/icons/welcome-ai.png" alt="" />
      <div>
        <h3>{t('ให้ AI ช่วยจดประชุมภาษาไทย', 'AI notes for meetings in Thai')}</h3>
        <p>
          {t(
            'เปิดไมค์ในห้องประชุมแล้วให้ Paxa ถอดเสียงอัตโนมัติพร้อมชื่อผู้พูดและเวลา ย้อนดูสิ่งที่ทีมตกลงกัน เลือกคำพูดมาเป็นร่างงาน วาระประชุม หรืออัปเดตทีม แล้วแก้ไขก่อนบันทึก',
            'Paxa automatically transcribes Thai speech from open meeting mics, with names and timestamps. Look back at decisions and edit a quote into a task, agenda item or team update.',
          )}
        </p>
      </div>
      <div class="welcome-example">
        {draft ? (
          <label>
            {t('ลองแก้ร่างงานได้เลย · ตัวอย่างนี้ไม่บันทึก', 'Edit this sample task · Changes aren’t saved')}
            <textarea rows={2} defaultValue={quote} />
          </label>
        ) : (
          <>
            <strong>{t('ตัวอย่างคำพูด · 10:15 น.', 'Sample transcript · 10:15 AM')}</strong>
            <p>“{quote}”</p>
          </>
        )}
        <button type="button" class="welcome-button" onClick={() => setDraft(!draft)}>
          {draft ? t('กลับไปดูคำพูด', 'Back to transcript') : t('ลองใช้เป็นร่างงาน', 'Try drafting a task')}
        </button>
      </div>
    </article>
  );
}

function Features() {
  const features = [
    [
      'chat',
      t('เดินเข้าไปคุยกัน', 'Walk up and talk'),
      t(
        'เดินเข้าใกล้เพื่อนเพื่อคุยเสียง จะเปิดกล้องให้เห็นหน้าหรือพิมพ์แชทก็ได้',
        'Walk over to a friend to talk, turn on your camera or send a message.',
      ),
    ],
    [
      'work',
      t('ทำงานข้างกัน', 'Work side by side'),
      t(
        'เข้าห้องประชุม แชร์หน้าจอ ส่งไฟล์ หรือเคาะประตูห้องส่วนตัวก่อนเข้า',
        'Meet in a shared room, present your screen, share files or knock on a private door.',
      ),
    ],
    [
      'play',
      t('ตั้งโต๊ะเล่นเกม', 'Play together'),
      t(
        'พักมาวาดรูปทายคำ จับสายลับ หรือดวลหมากรุกไทยกับเพื่อน',
        'Take a break to draw and guess, find the spy or challenge a friend to Thai chess.',
      ),
    ],
    [
      'decor',
      t('แต่งบ้านตามใจ', 'Make it yours'),
      t(
        'แบ่งห้อง เลือกเฟอร์นิเจอร์ จัดมุมโปรด แล้วแต่งตัวละครให้เป็นคุณ',
        'Design rooms, arrange furniture, find a cozy spot and dress up your avatar.',
      ),
    ],
  ];
  return (
    <section class="welcome-width welcome-features" id="features">
      <h2>{t('ตั้งวงทำอะไรได้บ้าง?', 'What can you do in TangWong?')}</h2>
      <div>
        {features.map(([art, name, description]) => (
          <article key={art} class={`welcome-${art}`}>
            <img width={192} height={96} src={`/icons/welcome-${art}.png`} alt="" />
            <h3>{name}</h3>
            <p>{description}</p>
          </article>
        ))}
        <SpeechFeature />
      </div>
    </section>
  );
}

function Guide() {
  return (
    <div class="welcome-width welcome-guide">
      <section id="steps">
        <h2>{t('เริ่มต้นใน 3 ขั้นตอน', 'Start in three steps')}</h2>
        <ol>
          <li>{t('ตั้งชื่อที่เพื่อนเรียก แล้วเลือกหน้าตาตัวละคร', 'Pick a nickname and an avatar.')}</li>
          <li>{t('สร้างบ้าน ตั้งชื่อให้บ้าน แล้วเดินเข้าไปสำรวจ', 'Create a house, name it and look around.')}</li>
          <li>{t('คัดลอกลิงก์ชวน ส่งให้เพื่อน แล้วเจอกันในบ้าน', 'Copy the invitation link and share it with your friends.')}</li>
        </ol>
      </section>
      <section id="faq">
        <h2>{t('คำถามที่พบบ่อย', 'Common questions')}</h2>
        <details>
          <summary>{t('AI ถอดเสียงที่ไหน ใครอ่านได้บ้าง?', 'Where does AI run and who can read the transcript?')}</summary>
          <p>
            {t(
              'ปกติ Paxa ถอดเสียงบนคลาวด์ จะเลือกถอดบนเครื่องแล้วส่งเฉพาะข้อความก็ได้ ระบบไม่เก็บไฟล์เสียง คนที่อยู่ในห้องรวมถึงคนที่เข้าทีหลังอ่านบทถอดเสียงย้อนหลังได้ 90 วัน',
              'Paxa runs in the cloud by default. You can transcribe on your device and share only text. Audio isn’t saved. Anyone in the room, including late arrivals, can read the last 90 days of transcripts.',
            )}
          </p>
        </details>
        <details>
          <summary>{t('มีลิงก์จากเพื่อนแล้ว ต้องสร้างบ้านไหม?', 'Do I need a house to accept an invite?')}</summary>
          <p>
            {t(
              'เปิดลิงก์ที่เพื่อนส่งมาได้เลย ถ้ายังไม่มีโปรไฟล์ แค่ตั้งชื่อก็เข้าไปหาเพื่อนได้',
              'Open the link your friend sent. If this is your first visit, enter a nickname to join them.',
            )}
          </p>
        </details>
        <details>
          <summary>{t('เล่นบนมือถือได้ไหม?', 'Can I join on my phone?')}</summary>
          <p>
            {t(
              'เปิดผ่านเบราว์เซอร์ได้เลย เลือกมุมมองแบบง่ายเพื่อสลับห้องและคุยกับเพื่อนบนจอเล็ก',
              'Open TangWong in your browser. Choose Simple view to switch rooms and talk on a smaller screen.',
            )}
          </p>
        </details>
        <details>
          <summary>{t('เปลี่ยนเครื่องแล้วกลับบ้านเดิมได้ไหม?', 'Can I use another device?')}</summary>
          <p>
            {t(
              'ผูกบัญชีในหน้าแรกบนเครื่องเดิมก่อน แล้วเข้าด้วยบัญชีเดียวกันบนเครื่องใหม่',
              'Link your profile on the original device first, then use the same sign-in on your new device.',
            )}
          </p>
        </details>
      </section>
    </div>
  );
}

function Welcome() {
  const canSignIn = useSignInAvailable();
  const join = useRef<HTMLElement>(null);
  const start = (signIn: boolean) => {
    const section = join.current;
    if (!section) return;
    const provider = signIn && section.querySelector<HTMLAnchorElement>('.signin a');
    const control = provider || section.querySelector<HTMLInputElement>('[autocomplete=nickname]');
    control?.focus({ preventScroll: true });
    control?.scrollIntoView({ block: 'center' });
  };
  return (
    <main class="onboard welcome">
      <header id="top">
        <div class="welcome-width">
          <a class="welcome-brand" href="#top">
            <img width={44} height={44} src="/icons/welcome-house.png" alt="" />
            {t('ตั้งวง', 'TangWong')}
          </a>
          <nav>
            <a href="#features">{t('ฟีเจอร์', 'Features')}</a>
            <a href="#steps">{t('วิธีเริ่มต้น', 'How to start')}</a>
            <a href="#faq">{t('คำถามที่พบบ่อย', 'FAQ')}</a>
            <PublicLinks />
          </nav>
          <div class="welcome-tools">
            <div class="welcome-language">
              <svg
                aria-hidden="true"
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
              >
                <circle cx="10" cy="10" r="8.5" />
                <ellipse cx="10" cy="10" rx="3.6" ry="8.5" />
                <path d="M2 10h16" />
              </svg>
              <LanguagePicker />
              <Icon name="down" />
            </div>
            <button type="button" class="welcome-button" onClick={() => start(canSignIn)}>
              {canSignIn ? t('เข้าสู่ระบบ', 'Sign in') : t('เริ่มต้น', 'Get started')}
            </button>
          </div>
        </div>
      </header>
      <section class="welcome-hero">
        <img
          class="welcome-garden"
          src={mode.value === 'night' ? '/icons/welcome-night.png' : '/icons/welcome-garden.png'}
          width={800}
          height={220}
          alt=""
        />
        <div class="welcome-width">
          <h1>
            {t('บ้านพิกเซล', 'A pixel home')}
            <br />
            <span>{t('ของพวกเรา', 'for friends')}</span>
            <Icon name="heart" />
          </h1>
          <p>
            {t('ชวนเพื่อนมาคุยเสียง วิดีโอคอล ทำงาน', 'Talk, video chat, work and play games')}
            <br />
            {t('และเล่นเกมด้วยกันในบ้านที่แต่งได้ตามใจ', 'together in a space you design.')}
          </p>
          <div class="welcome-actions">
            <button type="button" class="welcome-button" onClick={() => start(false)}>
              <Icon name="play" />
              <span>{t('เริ่มใช้งานฟรี', 'Start for free')}</span>
            </button>
            <a class="welcome-button" href="#features">
              {t('สำรวจฟีเจอร์', 'Explore')} <Icon name="down" />
            </a>
          </div>
        </div>
      </section>
      <Features />
      <Guide />
      <section class="welcome-join" ref={join}>
        <div class="welcome-width">
          <div>
            <h2>{t('พร้อมตั้งวงหรือยัง?', 'Ready to join?')}</h2>
            <p>{t('เริ่มด้วยชื่อเล่นได้เลย ไม่ต้องสมัครสมาชิก', 'A nickname is all you need. No account required.')}</p>
            <SignInButtons next={location.pathname + location.search} />
            <DisplayOptions hideLanguage />
          </div>
          <ProfileForm title={t('คุณชื่ออะไร', 'What is your name?')} />
        </div>
        <CookieNote />
      </section>
    </main>
  );
}

function CookieNote() {
  return (
    <p class="fine centered">
      {t('ตั้งชื่อแล้วระบบจะจำคุณด้วยคุกกี้ในเครื่องนี้ อ่านรายละเอียดที่', 'Your browser saves your profile in a cookie. Read our')}{' '}
      <PrivacyLink />
    </p>
  );
}

/** Following an invitation goes straight to the profile, even on a first visit. */
export function Landing({ invited }: { invited: boolean }) {
  if (!invited) return <Welcome />;
  return (
    <main class="center-page onboard">
      <div class="onboard-intro">
        <img src="/icons/icon-192.png" alt="" width={72} height={72} />
        <h1>{t('ตั้งวง', 'TangWong')}</h1>
        <p>{appDescription()}</p>
        <p class="pill live">
          {t('มีคนชวนคุณเข้าบ้าน ตั้งชื่อก่อนแล้วเข้าได้เลย', 'You have an invitation. Enter a name to join the house.')}
        </p>
      </div>
      <DisplayOptions />
      <ProfileForm title={t('คุณชื่ออะไร', 'What is your name?')} />
      <div class="onboard-or">
        <SignInButtons next={location.pathname + location.search} />
      </div>
      <CookieNote />
    </main>
  );
}
