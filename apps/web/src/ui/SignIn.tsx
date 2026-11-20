import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { me, toast } from '../lib/store';
import { ConfirmButton } from './common';

type Providers = { google: boolean; line: boolean };
const providers = signal<Providers | null>(null);
let requested = false;
const PROVIDER_NAME = { google: 'Google', line: 'LINE' } as const;

function useProviders(): Providers | null {
  useEffect(() => {
    if (requested) return;
    requested = true;
    api
      .providers()
      .then((p) => {
        providers.value = p;
      })
      .catch(() => {
        providers.value = { google: false, line: false };
      });
  }, []);
  return providers.value;
}

const LOGIN_RESULT: Record<string, string> = {
  failed: 'เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง',
  cancelled: 'ยกเลิกการเข้าสู่ระบบแล้ว',
  expired: 'หน้าเข้าสู่ระบบหมดเวลา ลองใหม่อีกครั้ง',
};

/** Show the result of a sign-in redirect (`/?login=…`) once, then tidy the address bar. */
export function useLoginResult() {
  useEffect(() => {
    const url = new URL(location.href);
    const code = url.searchParams.get('login');
    if (!code) return;
    toast(LOGIN_RESULT[code] ?? LOGIN_RESULT.failed!);
    url.searchParams.delete('login');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }, []);
}

/** "Continue with LINE / Google" links. Hidden when the server has no providers configured. */
export function SignInButtons({ next, label = 'เข้าด้วย' }: { next: string; label?: string }) {
  const p = useProviders();
  if (!p || (!p.google && !p.line)) return null;
  const href = (k: keyof Providers) => `/api/auth/${k}/start?next=${encodeURIComponent(next)}`;
  return (
    <div class="signin">
      {p.line && (
        <a class="btn line" href={href('line')}>
          {label} LINE
        </a>
      )}
      {p.google && (
        <a class="btn google" href={href('google')}>
          {label} Google
        </a>
      )}
    </div>
  );
}

/** Home card: link this device's profile to LINE/Google so it works on every device. */
export function AccountCard() {
  const p = useProviders();
  const cur = me.value;
  if (!cur || !p || (!p.google && !p.line)) return null;
  return (
    <div class="px home-card account">
      <h2>บัญชี</h2>
      {cur.provider ? (
        <p>ผูกกับ {PROVIDER_NAME[cur.provider]} แล้ว เข้าจากเครื่องอื่นด้วยปุ่มเดียวกันจะได้บ้านและชิปชุดเดิม</p>
      ) : (
        <p class="muted">ตอนนี้เป็นบัญชีในเครื่องนี้เท่านั้น ผูกไว้เพื่อใช้ต่อในมือถือหรือเครื่องอื่นได้</p>
      )}
      <SignInButtons next="/" label={cur.provider ? 'ผูกเพิ่มกับ' : 'ผูกกับ'} />
      <p class="fine">เราขอแค่ชื่อที่แสดงและรหัสผู้ใช้จาก LINE/Google ไม่ขออีเมล ไม่โพสต์อะไรแทนคุณ</p>
    </div>
  );
}

/** Schedule modal section: link the house to a LINE group for new-game posts and 30-minute reminders. */
export function LineGroupLink({ house, staff }: { house: string; staff: boolean }) {
  const [info, setInfo] = useState<{ enabled: boolean; linked: boolean } | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const load = () =>
    api
      .line(house)
      .then(setInfo)
      .catch(() => setInfo(null));
  useEffect(() => {
    void load();
  }, [house]);
  if (!info?.enabled) return null;
  return (
    <section class="linegroup">
      <h3>แจ้งเตือนเข้ากลุ่ม LINE</h3>
      {info.linked ? (
        <p>
          ผูกกลุ่มแล้ว: บอทจะโพสต์เมื่อมีนัดใหม่ และเตือนก่อนเริ่ม 30 นาที{' '}
          {staff && (
            <ConfirmButton
              class="btn sm ghost"
              label="เลิกผูก"
              confirm="เลิกผูกเลย?"
              onConfirm={() =>
                void api
                  .lineUnlink(house)
                  .then(load)
                  .catch((e) => toast(errorText(e)))
              }
            />
          )}
        </p>
      ) : staff ? (
        code ? (
          <ol>
            <li>เพิ่มบัญชี LINE ทางการของตั้งวง (บอท) เข้ากลุ่มเพื่อน</li>
            <li>
              พิมพ์ในกลุ่ม: <b class="code">ตั้งวง {code}</b>
            </li>
            <li>รหัสใช้ได้ครั้งเดียว ภายใน 30 นาที</li>
            <li>
              <button type="button" class="btn sm" onClick={() => void load()}>
                เช็กสถานะ
              </button>
            </li>
          </ol>
        ) : (
          <p>
            ให้บอทโพสต์นัดและเตือนเพื่อนในกลุ่ม LINE อัตโนมัติ{' '}
            <button
              type="button"
              class="btn sm primary"
              onClick={() =>
                void api
                  .lineLink(house)
                  .then((r) => setCode(r.code))
                  .catch((e) => toast(errorText(e)))
              }
            >
              ผูกกลุ่ม LINE
            </button>
          </p>
        )
      ) : (
        <p class="muted">เจ้าของบ้านหรือผู้ช่วยดูแลผูกกลุ่ม LINE ได้ เพื่อให้บอทเตือนนัดในกลุ่ม</p>
      )}
    </section>
  );
}
