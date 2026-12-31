import { documentPath } from '../../lib/browser-wasm';

/** Browser fallback while the shared world module is compiling or offline. */
function viewerPath(path: string, miro: boolean) {
  const found = documentPath(path, miro);
  if (found !== undefined) return found;
  if (miro) {
    const id = /^\/app\/(?:board|live-embed)\/([a-zA-Z0-9_-]{6,128}={0,2})\/?$/.exec(path)?.[1];
    return id ? ['miro', id] : null;
  }
  return /^\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{10,180})(?:\/(?:edit|view|preview|embed)?)?$/
    .exec(path)
    ?.slice(1);
}

/** Rebuild the canonical viewer URL from the file ID. Never forward a share token, query string or fragment. */
export function roomDocument(link: string): { provider: string; src: string } | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const miro = url.origin === 'https://miro.com';
  if (url.username || url.password || (!miro && url.origin !== 'https://docs.google.com')) return null;
  const parts = viewerPath(url.pathname, miro);
  if (!parts) return null;
  const [kind, id] = parts;
  if (miro) return { provider: 'Miro', src: `https://miro.com/app/live-embed/${id}/` };
  const base = `https://docs.google.com/${kind}/d/${id}`;
  if (kind === 'presentation') return { provider: 'Google Slides', src: `${base}/embed` };
  if (kind === 'spreadsheets') {
    const gid = url.searchParams.get('gid') ?? new URLSearchParams(url.hash.slice(1)).get('gid');
    return { provider: 'Google Sheets', src: `${base}/preview${gid && /^\d{1,12}$/.test(gid) ? `?gid=${gid}` : ''}` };
  }
  return { provider: 'Google Docs', src: `${base}/preview` };
}
