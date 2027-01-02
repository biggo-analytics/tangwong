import { useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { t } from '../lib/i18n';
import { toast } from '../lib/store';
import { ExpandRow, SettingsGroup, SwitchRow } from './HouseRows';

// A file of its own: these rows need the house's shared UI, which the /connect page must not load.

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

/** House settings: the owner decides whether AI assistants may read this house at all. Off by default. */
export function AiReadSwitch({ on, houseId, online }: { on: boolean; houseId: string; online: boolean }) {
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof api.aiAudit>> | string | null>(null);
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
  const load = () => {
    setRows(null);
    void api.aiAudit(houseId).then(setRows, (e) => setRows(errorText(e)));
  };
  return (
    <div class="ai-read">
      <SettingsGroup title="ผู้ช่วย AI">
        <SwitchRow
          icon="fxRobot"
          name="ให้ AI อ่านข้อมูลบ้านนี้"
          note={on ? 'อ่านได้ตามสิทธิ์ของสมาชิกที่เชื่อมไว้' : 'ปิดอยู่ ไม่มีผู้ช่วยตัวไหนอ่านได้'}
          checked={on}
          disabled={busy || !online}
          onClick={() => void flip()}
        />
        <ExpandRow
          icon="restart"
          label={
            <>
              <b>ดูว่าใครใช้ผู้ช่วยตัวไหน</b>
              <small>ดูการใช้งานล่าสุด</small>
            </>
          }
          onOpen={load}
        >
          {rows === null ? (
            <p role="status">กำลังโหลด…</p>
          ) : typeof rows === 'string' ? (
            <p role="alert">{rows}</p>
          ) : (
            <ul class="hs-list">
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
        </ExpandRow>
      </SettingsGroup>
      <p class="fine">ไม่รวมแชทส่วนตัว กลุ่มส่วนตัว และไฟล์ เมื่อเปิด ผู้ให้บริการ AI จะได้รับข้อมูลที่อ่าน ปิดแล้วหยุดทันที</p>
    </div>
  );
}
