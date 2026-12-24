import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { t } from '../lib/i18n';
import { me, toast } from '../lib/store';

const TOOL_NAMES: Record<string, string> = {
  list_houses: 'ดูรายชื่อบ้าน',
  house_overview: 'ดูห้องและคนออนไลน์',
  read_chat: 'อ่านแชท',
  read_board: 'อ่านบอร์ด',
  list_events: 'ดูนัด',
  list_team_tasks: 'ดูงานของทีม',
};

const when = (ms: number) =>
  new Date(ms).toLocaleString(t('th-TH', 'en-GB'), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** The page an AI assistant sends a person to (/connect): who asks, which houses, what it can and cannot do. */
export function ConnectPage() {
  const query = location.search.replace(/^\?/, '');
  const params = new URLSearchParams(query);
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.mcpConsent>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.mcpConsent(query).then(
      (r) => {
        setInfo(r);
        setPicked(new Set(r.houses.map((h) => h.id)));
      },
      () => setFailed(true),
    );
  }, [query, me.value?.uid]);
  const allow = async () => {
    if (busy || !picked.size) return;
    setBusy(true);
    try {
      const r = await api.mcpAuthorize({
        client_id: params.get('client_id') ?? '',
        redirect_uri: params.get('redirect_uri') ?? '',
        ...(params.get('state') ? { state: params.get('state')! } : {}),
        code_challenge: params.get('code_challenge') ?? '',
        houses: [...picked],
      });
      location.href = r.redirect;
    } catch (e) {
      toast(errorText(e));
      setBusy(false);
    }
  };
  return (
    <main class="center-page">
      <div class="px notice-card connect">
        <h2>{t('เชื่อมต่อผู้ช่วย AI', 'Connect an AI assistant')}</h2>
        {failed ? (
          <p role="alert">
            {t('ลิงก์นี้ใช้ไม่ได้ ให้แอปที่ขอเชื่อมต่อส่งมาใหม่', 'This link is not valid. Ask the app to start again.')}
          </p>
        ) : !info ? (
          <p role="status">{t('กำลังโหลด…', 'Loading…')}</p>
        ) : (
          <>
            <p>
              <b>{info.client.name}</b> ({info.client.host}){' '}
              {t('ขออ่านบ้านของคุณแบบอ่านอย่างเดียว', 'wants read-only access to your houses.')}
            </p>
            <ul class="connect-can">
              <li>
                {t(
                  'อ่านได้: แชท บอร์ดและความคิดเห็น นัด งานของทีม ห้องและคนออนไลน์',
                  'Can read: chat, board and comments, events, team tasks, rooms and who is online.',
                )}
              </li>
              <li>
                {t(
                  'ทำไม่ได้: เขียน ส่งข้อความ แก้ไข อ่านข้อความส่วนตัว หรือไฟล์',
                  'Cannot: write, send messages, change anything, read private messages or files.',
                )}
              </li>
              <li>
                {t(
                  'สิ่งที่อ่านจะถูกส่งไปที่ผู้ให้บริการของผู้ช่วยตัวนี้ ตัดการเชื่อมต่อได้ทุกเมื่อที่หน้าแรก',
                  'What it reads goes to the provider of this assistant. You can disconnect any time on the home page.',
                )}
              </li>
            </ul>
            {info.houses.length ? (
              <fieldset>
                <legend>{t('เลือกบ้านที่ให้อ่าน', 'Choose the houses it may read')}</legend>
                {info.houses.map((h) => (
                  <label key={h.id} class="connect-house">
                    <input
                      type="checkbox"
                      checked={picked.has(h.id)}
                      onChange={(e) => {
                        const next = new Set(picked);
                        if (e.currentTarget.checked) next.add(h.id);
                        else next.delete(h.id);
                        setPicked(next);
                      }}
                    />{' '}
                    {h.name}
                  </label>
                ))}
              </fieldset>
            ) : (
              <p role="status">
                {t(
                  'ยังไม่มีบ้านที่เจ้าของเปิด “อนุญาตให้ AI อ่าน” เจ้าของเปิดได้ที่ ตั้งค่าบ้าน',
                  'No house allows AI reading yet. An owner can turn it on in the house settings.',
                )}
              </p>
            )}
            <div class="row">
              <button type="button" class="btn primary" disabled={busy || !picked.size} onClick={() => void allow()}>
                {t('อนุญาต', 'Allow')}
              </button>
              <a class="btn" href={info.deny}>
                {t('ไม่อนุญาต', 'Deny')}
              </a>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

/** The apps this person connected, with a button to cut each one off. Hidden while there are none. */
export function ConnectedApps() {
  const [apps, setApps] = useState<Awaited<ReturnType<typeof api.mcpApps>>>([]);
  const uid = me.value?.uid;
  const load = () => api.mcpApps().then(setApps, () => undefined);
  useEffect(() => {
    if (uid) void load();
  }, [uid]);
  if (!apps.length) return null;
  const cut = async (id: string) => {
    try {
      await api.mcpDisconnect(id);
      toast(t('ตัดการเชื่อมต่อแล้ว', 'Disconnected.'));
      await load();
    } catch (e) {
      toast(errorText(e));
    }
  };
  return (
    <div class="px home-card connected-apps">
      <h2>{t('แอปที่เชื่อมต่อ', 'Connected apps')}</h2>
      <ul class="links">
        {apps.map((a) => (
          <li key={a.id}>
            <span>{a.name}</span>
            <small>
              {a.houses.length
                ? a.houses.map((h) => h.name).join(', ')
                : t('ไม่มีบ้านที่อ่านได้แล้ว', 'No readable houses left')}{' '}
              · {a.last ? `${t('ใช้ล่าสุด', 'Last used')} ${when(a.last)}` : t('ยังไม่เคยใช้', 'Never used')}
            </small>
            <button type="button" class="btn sm stop" onClick={() => void cut(a.id)}>
              {t('ตัดการเชื่อมต่อ', 'Disconnect')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** House settings: the owner decides whether AI assistants may read this house at all. Off by default. */
export function AiReadSwitch({ on, houseId, online }: { on: boolean; houseId: string; online: boolean }) {
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof api.aiAudit>> | null>(null);
  const flip = async () => {
    if (busy || !online) return;
    setBusy(true);
    try {
      await api.setAiRead(houseId, !on);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="ai-read">
      <h3>อนุญาตให้ AI อ่าน</h3>
      <p class="fine">
        เมื่อเปิด สมาชิกที่เชื่อมผู้ช่วย AI ของตัวเองจะให้ผู้ช่วยอ่านบ้านนี้ได้ (อ่านอย่างเดียว ไม่รวมข้อความส่วนตัวและไฟล์)
        สิ่งที่อ่านจะถูกส่งไปที่ผู้ให้บริการของผู้ช่วยนั้น ปิดไว้ก่อนเสมอ ปิดเมื่อไรก็หยุดทันที
      </p>
      <button
        type="button"
        class={`btn sm ${on ? 'stop' : 'primary'}`}
        disabled={busy || !online}
        onClick={() => void flip()}
      >
        {on ? 'ปิดการอ่านของ AI' : 'เปิดให้ AI อ่าน'}
      </button>{' '}
      <button
        type="button"
        class="btn sm"
        onClick={() => void api.aiAudit(houseId).then(setRows, (e) => toast(errorText(e)))}
      >
        ดูว่าใครใช้อะไร
      </button>
      {rows && (
        <ul class="links">
          {rows.length ? (
            rows.map((r) => (
              <li key={`${r.at}-${r.tool}-${r.who}`}>
                <span>
                  {r.who || 'อดีตสมาชิก'} · {r.app}
                </span>
                <small>
                  {TOOL_NAMES[r.tool] ?? r.tool} · {when(r.at)}
                </small>
              </li>
            ))
          ) : (
            <li>ยังไม่มีการใช้งาน</li>
          )}
        </ul>
      )}
    </div>
  );
}
