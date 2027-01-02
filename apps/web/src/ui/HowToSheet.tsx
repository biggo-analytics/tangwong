import { Modal } from './common';
import { HOWTO } from './howto';
import '../styles/howto.css';

export function HowToSheet({ game, onClose }: { game: string; onClose: () => void }) {
  const text = HOWTO[game];
  if (!text) return null;
  return (
    <Modal open onClose={onClose} icon="help" title={`วิธีเล่น${text.name}`} size="sm" sheet>
      <div class="howto">
        <p>{text.goal}</p>
        <dl>
          {text.steps.map(([head, body]) => (
            <div key={head}>
              <dt>{head}</dt>
              <dd>{body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Modal>
  );
}
