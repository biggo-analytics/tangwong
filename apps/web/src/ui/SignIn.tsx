import { signal } from '@preact/signals';
import { SIGN_IN_NAMES, SIGN_IN_PROVIDERS, type SignInProvider } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { me, toast } from '../lib/store';
import { ConfirmButton } from './common';

type Providers = Partial<Record<SignInProvider, boolean>>;
const providers = signal<Providers | null>(null);
let requested = false;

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
        providers.value = {};
      });
  }, []);
  return providers.value;
}

/** The providers this server offers, in button order. */
const offered = (p: Providers | null): SignInProvider[] => (p ? SIGN_IN_PROVIDERS.filter((k) => p[k]) : []);

const LOGIN_RESULT: Record<string, string> = {
  failed: 'เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง',
  cancelled: 'ยกเลิกการเข้าสู่ระบบแล้ว',
  expired: 'หน้าเข้าสู่ระบบหมดเวลา ลองใหม่อีกครั้ง',
  linked: 'ผูกบัญชีแล้ว เข้าจากเครื่องอื่นด้วยปุ่มเดียวกันจะเป็นคนเดิม บ้านและชิปตามไปด้วย',
  existing: 'เข้าบัญชีเดิมที่เคยผูกไว้แล้ว',
  new: 'สร้างบัญชีใหม่แล้ว เข้าจากเครื่องอื่นด้วยปุ่มเดียวกันจะเป็นคนเดิม',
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

/** "Continue with LINE / Google / …" links. Hidden when the server has no providers configured. */
export function SignInButtons({ next, label = 'เข้าด้วย' }: { next: string; label?: string }) {
  const list = offered(useProviders());
  if (!list.length) return null;
  return (
    <div class="signin">
      {list.map((k) => (
        <a key={k} class={`btn ${k}`} href={`/api/auth/${k}/start?next=${encodeURIComponent(next)}`}>
          {label} {SIGN_IN_NAMES[k]}
        </a>
      ))}
    </div>
  );
}

/** Home card: link this device's profile to a sign-in so it works on every device; see and undo links. */
export function AccountCard() {
  const p = useProviders();
  const cur = me.value;
  const [links, setLinks] = useState<Awaited<ReturnType<typeof api.links>> | null>(null);
  const [sure, setSure] = useState<string | null>(null);
  const load = () =>
    api
      .links()
      .then(setLinks)
      .catch(() => setLinks([]));
  useEffect(() => {
    if (cur) void load();
  }, [cur?.uid, cur?.provider]);
  if (!cur || !offered(p).length) return null;
  const unlink = async (id: string) => {
    try {
      const r = await api.unlink(id);
      setSure(null);
      toast(r.left ? 'ยกเลิกผูกแล้ว' : 'ยกเลิกผูกแล้ว ตอนนี้บัญชีใช้ได้เฉพาะในเครื่องนี้');
      me.value = await api.me();
      await load();
    } catch (e) {
      toast(errorText(e));
    }
  };
  return (
    <div class="px home-card account">
      <h2>บัญชี</h2>
      {links && links.length > 0 ? (
        <>
          <p>ผูกไว้ {links.length} บัญชี เข้าจากเครื่องอื่นด้วยบัญชีไหนก็ได้ จะได้บ้านและชิปชุดเดิม</p>
          <ul class="links">
            {links.map((l, i) => (
              <li key={l.id}>
                <span>{l.label ?? `บัญชีที่ ${i + 1}`}</span>
                {l.email ? (
                  <em>{l.email}</em>
                ) : (
                  // only Google gives an email; links made before it was asked for show it after the next sign-in
                  l.provider === 'google' && <em class="dim">ยังไม่มีอีเมล เข้าด้วยบัญชีนี้อีกครั้งเพื่อแสดง</em>
                )}
                <small>
                  {SIGN_IN_NAMES[l.provider] ?? l.provider} · ผูกเมื่อ{' '}
                  {new Date(l.at).toLocaleDateString('th-TH', { day: 'numeric', month: 'short' })}
                </small>
                {sure === l.id ? (
                  <button type="button" class="btn sm stop" onClick={() => void unlink(l.id)}>
                    {links.length === 1 ? 'ยืนยัน (จะเหลือแค่เครื่องนี้)' : 'ยืนยันยกเลิก'}
                  </button>
                ) : (
                  <button type="button" class="btn sm" onClick={() => setSure(l.id)}>
                    ยกเลิกผูก
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p class="muted">ตอนนี้เป็นบัญชีในเครื่องนี้เท่านั้น ผูกไว้เพื่อใช้ต่อในมือถือหรือเครื่องอื่นได้</p>
      )}
      <SignInButtons next="/" label={links?.length ? 'ผูกเพิ่มกับ' : 'ผูกกับ'} />
      <p class="fine">
        เราขอเพียงชื่อที่แสดงและรหัสผู้ใช้ (Google ให้อีเมลด้วย ซึ่งแสดงให้คุณเห็นในรายการนี้เท่านั้น) ไม่ขอรายชื่อเพื่อน และไม่โพสต์อะไรแทนคุณ
      </p>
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
