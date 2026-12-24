// Same fixture in workerd's SpaceDO and the Node SQLite benchmark. Chat and DM IDs deliberately
// collide. A message has two links inserted in reverse lexical order and may also carry a file.
export const messageCount = 800;
export function seedAttachments(exec: (query: string, ...args: string[]) => void, a: string, b: string) {
  const seq = `WITH RECURSIVE s(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM s WHERE i<${messageCount})`;
  const marker = "CASE WHEN i%3=0 THEN 'findAB' ELSE 'find%_' END";
  exec(`${seq} INSERT INTO chat(id, uid, name, text, scope, at, ch, file, fid)
    SELECT i+10000, 'u', 'one', 'chat'||i, CASE WHEN i%11=0 THEN 'near' ELSE 'all' END, i/8,
      CASE WHEN i%13=0 THEN 777 ELSE 0 END,
      json_object('id','f'||i,'name',${marker}||i,'type',CASE WHEN i%2=0 THEN 'image/png' ELSE 'application/pdf' END,
        'size',100,'uid','u','by','one','at',i/8), 'f'||i FROM s`);
  exec(
    `${seq} INSERT INTO dm(id, a, b, uid, text, at)
    SELECT i+10000, CASE WHEN i%5=0 THEN 'elsewhere1' ELSE ? END,
      CASE WHEN i%5=0 THEN 'elsewhere2' ELSE ? END, 'u', 'dm'||i, i/8 FROM s`,
    a,
    b,
  );
  const target = 'INSERT INTO links(kind,id,url,domain,label,ltype,at,ch,a,b)';
  for (const letter of ['z', 'a']) {
    exec(
      `${target}
      SELECT 'c', id, 'https://example.com/'||?||id, 'example.com', json_extract(file,'$.name'), 'link', at, ch, '', ''
      FROM chat WHERE id BETWEEN 10001 AND ${10000 + messageCount}`,
      letter,
    );
  }
  exec(`${target}
    SELECT 'd', id, 'https://example.com/d'||id, 'example.com',
      CASE WHEN (id-10000)%3=0 THEN 'findAB' ELSE 'find%_' END, 'link', at, -1, a, b
    FROM dm WHERE id BETWEEN 10001 AND ${10000 + messageCount}`);
}
