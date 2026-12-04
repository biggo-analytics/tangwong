import { signal } from '@preact/signals';
import type { SharedFile } from '@tangwong/protocol';

/** Picture types the browser shows inline (the same set the chat previews). */
export const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);

/** One picture in the viewer: who sent it and when, shown in the header. */
export interface ViewImage {
  house: string;
  file: SharedFile;
  who: string;
  at: number;
}

export interface ViewerState {
  images: ViewImage[];
  index: number;
  /** The link that was clicked; focus goes back to it on close. */
  opener: HTMLElement | null;
}

export const viewer = signal<ViewerState | null>(null);

/** The pictures of one list of messages, in message order (other files and text are skipped). */
export function imagesOf(
  house: string,
  msgs: { file?: SharedFile; uid: string; at: number; name?: string }[],
  who: (m: { uid: string; name?: string }) => string,
): ViewImage[] {
  const out: ViewImage[] = [];
  for (const m of msgs)
    if (m.file && IMAGE_TYPES.has(m.file.type)) out.push({ house, file: m.file, who: who(m), at: m.at });
  return out;
}

/** Open the viewer on `fileId` among `images`; a picture that is not in the list opens alone from `fallback`. */
export function openViewer(images: ViewImage[], fileId: string, fallback: ViewImage, opener: HTMLElement | null) {
  const i = images.findIndex((x) => x.file.id === fileId);
  viewer.value = i < 0 ? { images: [fallback], index: 0, opener } : { images, index: i, opener };
}

/** Plain left click only: modifier keys and other buttons keep the normal link (new tab). */
export const isPlainClick = (e: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
