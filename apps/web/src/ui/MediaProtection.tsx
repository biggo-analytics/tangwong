import { useState } from 'preact/hooks';
import { mediaDuration } from '../lib/media';
import { mediaNotificationPermission, requestMediaNotification } from '../lib/media-notice';
import { deviceNames, type GuardLevel, guardLevels, type MediaPrivacy } from '../lib/media-privacy';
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
      sub="รวมการแชร์จอ · บันทึกเฉพาะเบราว์เซอร์นี้ ไม่มีผลกับคนอื่นในบ้าน"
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
          <b>เมื่อเลือกระดับ “{policy.name}”</b>
          {policy.countdown ? (
            <ul>
              <li>ถ้าอยู่คนเดียวครบ 1 นาที ระบบจะเตือนและปิดทั้งหมดใน {policy.countdown} วินาทีหากไม่ตอบ</li>
              <li>ระหว่างประชุม คอล หรือแชร์จอ ถ้ายังมีคนอื่นอยู่ ระบบจะเตือนอย่างเดียว</li>
              <li>ในห้องทั่วไป เมื่อเปิดหน้าตั้งวงอยู่ การพูดโต้ตอบกันภายใน 30 วินาทีนับเป็นการใช้งาน ถ้าเริ่มนับถอยหลังแล้วต้องกดยืนยัน</li>
              <li>หยุดแชร์จอเมื่อออกจากห้องประชุม และปิดทั้งหมดเมื่อเลือกพักกินข้าวหรือไม่อยู่</li>
            </ul>
          ) : (
            <p>เตือนอย่างเดียวเมื่อไม่ได้ใช้งานหรือเลือกพัก ระบบจะถามก่อนเปิดอุปกรณ์ต่อเมื่อกดออกจากห้องประชุม</p>
          )}
          <p>หากเดินออกจากห้องประชุมโดยไม่ได้ยืนยัน ระบบจะปิดทั้งหมดเพื่อป้องกันการส่งต่อไปยังคนอื่น</p>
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
              ? 'เบราว์เซอร์บล็อกการแจ้งเตือนอยู่ เปิดสิทธิ์ของเว็บไซต์แล้วลองอีกครั้ง'
              : permission === 'unsupported'
                ? 'เครื่องนี้รองรับเฉพาะคำเตือนในหน้าตั้งวง'
                : 'เตือนเมื่อออกจากหน้าตั้งวง 3 นาที หรือเมื่อมีคำเตือนเรื่องอุปกรณ์ จะแสดงเฉพาะสถานะโดยไม่มีชื่อผู้ใช้'}
          </p>
        </div>
        <small>ปุ่มไมค์ที่แถบควบคุมใช้ปิดเสียง ถ้าต้องการหยุดใช้อุปกรณ์ ให้กดไอคอนอุปกรณ์นั้นที่แถบด้านบน หรือกด “ปิดทั้งหมด”</small>
        <small>
          ทุกระดับเตือนเมื่อแชร์จอครบ 15 นาที หรือเปิดกล้องครบ 30 นาที หากเบราว์เซอร์พักการทำงาน การแจ้งเตือนและการปิดอาจล่าช้า
        </small>
      </div>
    </Modal>
  );
}

const labels = { mic: 'หยุดใช้ไมค์', cam: 'หยุดใช้กล้อง', share: 'หยุดแชร์จอ' };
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
                <p>หากใช้งานต่อ คนที่อยู่ใกล้คุณนอกห้องอาจได้ยินเสียงหรือเห็นภาพที่คุณส่ง</p>
                {stopShare && <p>ระบบจะหยุดแชร์จอเมื่อออกจากห้องเสมอ</p>}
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
