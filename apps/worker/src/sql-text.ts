/**
 * The condition "this column contains this text", with A to Z in either case as in `LIKE`, and what to bind for its `?`.
 * `LIKE` itself takes patterns of at most 50 bytes in a Durable Object (16 Thai letters), and needs seconds for a text
 * that somebody wrote to be hard on it.
 */
export function contains(column: string, text: string): { where: string; arg: string } {
  const arg = text.replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
  return { where: `instr(${/[a-z]/.test(arg) ? `lower(${column})` : column}, ?) > 0`, arg };
}
