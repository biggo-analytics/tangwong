/** A link to a card: the house address plus `?task=<board>.<card>`; opening it signs in, joins the house and shows the card. */
export const cardLink = (board: string, card: string, loc: Pick<Location, 'origin' | 'pathname'> = location) =>
  `${loc.origin}/h/${loc.pathname.split('/')[2] ?? ''}?task=${board}.${card}`;

/** The card that this text is the link of, and nothing but the link, when it is a card of this house. */
export function linkedCard(text: string, loc: Pick<Location, 'pathname'> = location) {
  if (!/^https?:\/\/\S+$/.test(text) || !URL.canParse(text)) return null;
  const at = new URL(text);
  return at.pathname.split('/')[2] === loc.pathname.split('/')[2] ? parseTaskParam(at.searchParams.get('task')) : null;
}

/** `?task=12.345` → the board and card ids, or null for anything else. */
export function parseTaskParam(v: string | null): { board: number; card: number } | null {
  const m = /^(\d{1,12})\.(\d{1,12})$/.exec(v ?? '');
  return m ? { board: Number(m[1]), card: Number(m[2]) } : null;
}
