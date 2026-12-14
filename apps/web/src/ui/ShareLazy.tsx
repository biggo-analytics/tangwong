import { lazyOf } from '../lib/lazy';

/** The shared-screen view (pen, pointer, zoom), loaded the first time somebody shares a screen. */
export const ShareView = lazyOf(() => import('./ShareView').then((m) => m.ShareView));
