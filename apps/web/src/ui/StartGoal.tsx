import { signal } from '@preact/signals';
import { t } from '../lib/i18n';
import '../styles/start-goal.css';

type Goal = 'explore' | 'meet' | 'games' | 'work' | 'chat';
// A choice for this entry only. Links sent by someone else take priority.
const goal = signal<Goal>('explore');
export function takeGoal() {
  const chosen = goal.peek();
  goal.value = 'explore';
  return chosen;
}

export function StartGoal() {
  const choices: [Goal, string][] = [
    ['explore', t('สำรวจบ้าน', 'Explore')],
    ['chat', t('คุยกับเพื่อน', 'Chat')],
    ['meet', t('ประชุม', 'Meet')],
    ['work', t('ดูงานของฉัน', 'My work')],
    ['games', t('เล่นเกม', 'Play')],
  ];
  return (
    <fieldset class="start-goal" aria-label={t('เลือกจุดเริ่มต้น', 'Start with')}>
      <b>{t('เข้าบ้านแล้วอยากทำอะไร?', 'What do you want to do first?')}</b>
      {choices.map(([id, label]) => (
        <button
          key={id}
          class="btn sm"
          type="button"
          aria-pressed={id === goal.value}
          onClick={() => {
            goal.value = id;
          }}
        >
          {label}
        </button>
      ))}
    </fieldset>
  );
}
