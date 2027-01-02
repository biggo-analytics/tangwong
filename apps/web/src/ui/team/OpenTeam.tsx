import type { Member } from '@tangwong/protocol';
import { createPortal } from 'preact/compat';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';
import { lazyOf } from '../../lib/lazy';
import { Modal } from '../common';

export type TeamProps = {
  house: HouseSession;
  members: Member[];
  zone: string;
  /** The tool that it opens at. The first ones have links; the calendar of the house goes to the rest (ADR 0058). */
  initial?: 'dashboard' | 'work' | 'calendar' | 'content' | 'leave' | 'trello';
  task?: string;
  enter?: (zone: string) => void;
  talk?: (sid: number) => void;
};
const TeamHub = lazyOf<TeamProps>(() => import('./TeamHub').then((m) => m.TeamHub));

export function TeamDialog({ close, ...props }: TeamProps & { close: () => void }) {
  return (
    <Modal open icon="friends" title="พื้นที่ทีม" onClose={close}>
      <TeamHub {...props} />
    </Modal>
  );
}

/** Render above the meeting, outside its container and dark screen styles. */
export function OpenTeam(props: TeamProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" class="btn sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        พื้นที่ทีม
      </button>
      {open &&
        createPortal(
          <TeamDialog {...props} close={() => setOpen(false)} />,
          document.getElementById('app') ?? document.body,
        )}
    </>
  );
}
