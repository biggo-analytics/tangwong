import { useState } from 'preact/hooks';
import { mediaDuration } from '../lib/media';
import { mediaNotificationPermission, requestMediaNotification } from '../lib/media-notice';
import { deviceNames, type GuardLevel, guardLevels, type MediaPrivacy } from '../lib/media-privacy';
import { toast } from '../lib/store';
import { Icon, Modal, Toggle } from './common';
import '../styles/media-protection.css';

function ProtectionSettings({ privacy }: { privacy: MediaPrivacy }) {
  const [permission, setPermission] = useState(mediaNotificationPermission);
  const [asking, setAsking] = useState(false);
  const level = privacy.level.value;
  const policy = guardLevels[level];
  const notifications = async (on: boolean) => {
    if (!on) return privacy.setNotices(false);
    setAsking(true);
    const result = await requestMediaNotification();
    setAsking(false);
    setPermission(result);
    privacy.setNotices(result === 'granted');
  };
  return (
    <Modal
      open
      onClose={() => (privacy.settings.value = false)}
      icon="shield"
      title="ป้องกันลืมปิดไมค์และกล้อง"
      sub="รวมการแชร์จอ · ตั้งค่าเฉพาะเบราว์เซอร์นี้"
      size="md"
    >
      <div class="guard-settings">
        <fieldset>
          <legend>ระดับการป้องกัน</legend>
          {(Object.keys(guardLevels) as GuardLevel[]).map((id) => {
            const item = guardLevels[id];
            return (
              <label key={id} class={level === id ? 'selected' : ''}>
                <input
                  type="radio"
                  name="guard-level"
                  aria-label={item.name}
                  checked={level === id}
                  onChange={() => privacy.choose(id)}
                />
                <span>
                  <b>
                    {item.name}
                    {id === 'general' && ' · ค่าเริ่มต้น'}
                  </b>
                  <small>
                    เตือนเมื่อไม่ได้ใช้งาน {item.idle} นาที ·{' '}
                    {item.countdown ? `ปิดใน ${item.countdown} วินาทีหากไม่ตอบ` : 'ให้คุณปิดเอง'}
                  </small>
                </span>
              </label>
            );
          })}
        </fieldset>
        <div class="guard-details">
          <b>ระดับ “{policy.name}”</b>
          {policy.countdown ? (
            <ul>
              <li>อยู่คนเดียวครบ 1 นาทีจะมีคำเตือน หากไม่ตอบใน {policy.countdown} วินาที ระบบจะปิดทั้งหมด</li>
              <li>ถ้ายังมีคนอื่นอยู่ระหว่างประชุม คอล หรือแชร์จอ ระบบจะเตือนอย่างเดียว</li>
              <li>
                ในห้องทั่วไป ถ้าเปิดหน้าตั้งวงและคุยโต้ตอบกันภายใน 30 วินาที จะถือว่ายังใช้งานอยู่ หากเริ่มนับถอยหลังแล้ว ให้กด “ยังใช้งานอยู่”
              </li>
              <li>ออกจากห้องประชุมจะหยุดแชร์จอ เลือกพักกินข้าวหรือไม่อยู่จะปิดทั้งหมด</li>
            </ul>
          ) : (
            <p>เมื่อพักหรือไม่ได้ใช้งาน ระบบจะเตือนอย่างเดียว เมื่อกดออกจากห้องประชุม คุณเลือกได้ว่าจะเปิดอุปกรณ์ต่อไหม</p>
          )}
          <p>ถ้าเดินออกจากห้องประชุมโดยไม่ยืนยัน ระบบจะปิดทั้งหมด</p>
        </div>
        <div class="guard-details">
          <Toggle
            label="แจ้งเตือนบนเครื่องเมื่อไปใช้แอปอื่น"
            checked={asking || (privacy.notices.value && permission === 'granted')}
            disabled={asking || permission === 'unsupported' || permission === 'denied'}
            onChange={(on) => void notifications(on)}
          />
          <p>
            {permission === 'denied'
              ? 'อนุญาตการแจ้งเตือนในการตั้งค่าเว็บไซต์แล้วลองอีกครั้ง'
              : permission === 'unsupported'
                ? 'เครื่องนี้รองรับเฉพาะคำเตือนในหน้าตั้งวง'
                : 'เตือนเมื่อออกจากหน้าตั้งวงครบ 3 นาทีหรือมีคำเตือนเรื่องอุปกรณ์ แสดงเฉพาะสถานะ ไม่แสดงชื่อ'}
          </p>
        </div>
        <div class="guard-details">
          <p>
            ไอคอนกล้องและแชร์จอที่แถบด้านบนหยุดให้ทันที ส่วนปุ่มไมค์และไอคอนไมค์ปิดเฉพาะเสียง เบราว์เซอร์จึงยังแสดงว่าใช้ไมค์อยู่
            หากต้องการหยุดใช้ไมค์ด้วย ให้กด “ปิดทั้งหมด”
          </p>
          {/* a muted microphone is still held, and the bar with this button is gone by then */}
          {(privacy.active().length > 0 || privacy.media.micInput.value) && (
            <button
              type="button"
              class="btn sm"
              onClick={() => {
                privacy.media.stopBroadcast();
                toast('ปิดไมค์ กล้อง และหยุดแชร์จอแล้ว');
              }}
            >
              ปิดทั้งหมด
            </button>
          )}
        </div>
        <small>ทุกระดับเตือนเมื่อแชร์จอครบ 15 นาทีหรือเปิดกล้องครบ 30 นาที ถ้าเบราว์เซอร์พักการทำงาน ระบบอาจเตือนหรือปิดช้า</small>
      </div>
    </Modal>
  );
}

/** The microphone is only muted here (MediaPrivacy.off), so it says so, like the button in the floating window. */
const labels = { mic: 'ปิดไมค์', cam: 'หยุดใช้กล้อง', share: 'หยุดแชร์จอ' };
function DeviceButtons({ privacy }: { privacy: MediaPrivacy }) {
  const now = privacy.now.value;
  return (
    <>
      {privacy.active().map((kind) => {
        const ptt = kind === 'mic' && privacy.media.pushToTalk.value;
        return (
          <button
            type="button"
            key={kind}
            class="guard-device"
            aria-label={labels[kind]}
            title={labels[kind]}
            onClick={() => privacy.off(kind)}
          >
            <Icon name={kind === 'share' ? 'screen' : kind} />
            <span>{ptt ? 'กดพูด' : deviceNames[kind]}</span>
            <time>{mediaDuration(now - privacy.media.startedAt(kind))}</time>
          </button>
        );
      })}
      <button type="button" class="guard-stop" onClick={() => privacy.stop('ปิดไมค์ กล้อง และหยุดแชร์จอแล้ว')}>
        ปิดทั้งหมด
      </button>
    </>
  );
}

function LiveBar({ privacy }: { privacy: MediaPrivacy }) {
  const notice = privacy.reminder.value;
  const count = privacy.count.value;
  const remaining = notice?.deadline ? Math.max(0, Math.ceil((notice.deadline - privacy.now.value) / 1000)) : 0;
  return (
    <>
      <section class="guard-bar" aria-label="อุปกรณ์ที่เปิดอยู่">
        <button
          type="button"
          class="guard-options"
          aria-label="ตั้งค่าการป้องกัน"
          title="ตั้งค่าการป้องกัน"
          onClick={() => (privacy.settings.value = true)}
        >
          <Icon name="shield" />
          <span>เปิดอยู่</span>
        </button>
        <DeviceButtons privacy={privacy} />
        {count !== null && <span class="guard-count">ในระยะ {count} คน</span>}
      </section>
      {notice && (
        <aside class={`guard-notice px${notice.deadline ? ' urgent' : ''}`} aria-label="เตือนอุปกรณ์ที่เปิดอยู่">
          <div class="guard-title">
            <Icon name="shield" />
            <b role="alert">{notice.text}</b>
            {notice.until > 0 && (
              <button type="button" class="icon-btn" aria-label="ปิดคำเตือน" onClick={() => privacy.acknowledge()}>
                <Icon name="close" />
              </button>
            )}
          </div>
          {!notice.until && (
            <>
              <div class="guard-row">
                <DeviceButtons privacy={privacy} />
              </div>
              {notice.deadline > 0 && (
                <p>
                  หากไม่ตอบ ระบบจะปิดทั้งหมดใน <b>{remaining}</b> วินาที
                </p>
              )}
              <div class="guard-actions">
                <button type="button" class="btn sm" onClick={() => privacy.acknowledge(true)}>
                  เตือนอีก 5 นาที
                </button>
                <button type="button" class="btn sm primary" onClick={() => privacy.acknowledge()}>
                  ยังใช้งานอยู่
                </button>
              </div>
            </>
          )}
        </aside>
      )}
    </>
  );
}

export function MediaProtection({
  privacy,
  leaving,
  onCancel,
  exit,
}: {
  privacy: MediaPrivacy;
  leaving: boolean;
  onCancel: () => void;
  exit: (keep: boolean) => void;
}) {
  const active = privacy.active();
  const stopShare = privacy.media.share.value && privacy.level.value !== 'general';
  return (
    <>
      {active.length > 0 && <LiveBar privacy={privacy} />}
      {privacy.settings.value && <ProtectionSettings privacy={privacy} />}
      {leaving && (
        <Modal open icon="shield" title="ออกจากห้องประชุม" onClose={onCancel} size="sm">
          <div class="guard-exit">
            {active.length > 0 ? (
              <>
                <b>ยังเปิดอยู่ · {active.map((k) => deviceNames[k]).join(' · ')}</b>
                <p>ถ้าเปิดไว้ คนใกล้คุณนอกห้องอาจได้ยินเสียงหรือเห็นภาพของคุณ</p>
                {stopShare && <p>เมื่อออกจากห้อง การแชร์จอจะหยุดเสมอ</p>}
              </>
            ) : (
              <p>ปิดอุปกรณ์แล้ว ออกจากห้องประชุมเลยไหม</p>
            )}
            <div class="guard-actions">
              {active.some((k) => k !== 'share' || !stopShare) && (
                <button type="button" class="btn" onClick={() => exit(true)}>
                  ใช้งานต่อ
                </button>
              )}
              <button type="button" class="btn primary" onClick={() => exit(false)}>
                {active.length ? 'ปิดทั้งหมดแล้วออก' : 'ออกจากห้อง'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
