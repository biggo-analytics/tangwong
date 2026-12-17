import type { LocalMedia } from '../lib/media';
import { VoiceDraft } from './VoiceDraft';

/** Only the current speaker can insert into the unsent standup update. */
export function StandupSpeech({
  media,
  turn,
  append,
}: {
  media: LocalMedia;
  turn: string | null;
  append: (field: number, text: string) => boolean;
}) {
  return <VoiceDraft media={media} turn={turn} onInsert={(text, field) => append(field, text)} />;
}
