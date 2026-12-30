import { createHash, randomBytes } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { closePeople, twoInHouse } from './helpers';

test.afterEach(closePeople);

const REDIRECT = 'http://127.0.0.1:31125/callback';

test('an owner allows AI reading, a member connects an assistant and later disconnects it', async ({ browser }) => {
  const errors: string[] = [];
  const { a, b } = await twoInHouse(browser, errors, 'บ้านผู้ช่วย');
  const house = new URL(a.url()).pathname.split('/')[2]!;

  // Off by default: B finds no house to offer. Only then does the owner turn it on in the house settings.
  await a.getByRole('button', { name: 'สมาชิก' }).click();
  await a.getByRole('tab', { name: 'ตั้งค่าบ้าน' }).click();
  await expect(a.getByRole('button', { name: 'เปิดให้ AI อ่าน' })).toBeVisible();
  await a.getByRole('button', { name: 'เปิดให้ AI อ่าน' }).click();
  await expect(a.getByRole('button', { name: 'ปิดการอ่านของ AI' })).toBeVisible();

  // The assistant registers itself and sends B to the authorization endpoint.
  const client = await b.evaluate(async (redirect) => {
    const r = await fetch('/oauth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'ผู้ช่วยทดสอบ', redirect_uris: [redirect] }),
    });
    return ((await r.json()) as { client_id: string }).client_id;
  }, REDIRECT);
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: client,
    redirect_uri: REDIRECT,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'abc',
  });
  await b.route('http://127.0.0.1:31125/**', (route) => route.fulfill({ status: 200, body: 'ok' }));
  await b.goto(`/oauth/authorize?${query}`);
  await expect(b.getByRole('heading', { name: 'เชื่อมต่อผู้ช่วย AI' })).toBeVisible();
  await expect(b.getByText('ผู้ช่วยทดสอบ')).toBeVisible();
  await expect(b.getByText('127.0.0.1:31125', { exact: true })).toBeVisible();
  await expect(b.getByText('ส่งข้อความหรือแก้ไขข้อมูลไม่ได้ อ่านแชทส่วนตัว กลุ่มส่วนตัว และไฟล์ไม่ได้')).toBeVisible();
  await expect(b.getByLabel('บ้านผู้ช่วย')).not.toBeChecked();
  await expect(b.getByRole('button', { name: 'อนุญาต' })).toBeDisabled();
  await b.getByLabel('บ้านผู้ช่วย').check();
  const back = b.waitForURL(/127\.0\.0\.1:31125\/callback\?/);
  await b.getByRole('button', { name: 'อนุญาต' }).click();
  await back;
  const result = new URL(b.url());
  expect(result.searchParams.get('state')).toBe('abc');

  const token = await b.request.post('/oauth/token', {
    form: {
      grant_type: 'authorization_code',
      code: result.searchParams.get('code')!,
      client_id: client,
      redirect_uri: REDIRECT,
      code_verifier: verifier,
    },
  });
  expect(token.status()).toBe(200);
  const access = ((await token.json()) as { access_token: string }).access_token;
  const mcp = (name: string, args: object = {}) =>
    b.request.post('/mcp', {
      headers: { Authorization: `Bearer ${access}` },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    });
  const houses = (await (await mcp('list_houses')).json()) as { result: { content: { text: string }[] } };
  expect(JSON.parse(houses.result.content[0]!.text).houses[0].id).toBe(house);

  expect((await mcp('read_board', { house })).status()).toBe(200);

  // B sees the app on the home page and cuts it off; the token stops working at once.
  await b.goto('/');
  await expect(b.getByRole('heading', { name: 'แอปที่เชื่อมต่อ' })).toBeVisible();
  await expect(b.getByText('บ้านผู้ช่วย', { exact: false }).first()).toBeVisible();
  await b.getByRole('button', { name: 'ตัดการเชื่อมต่อ' }).click();
  await expect(b.getByRole('heading', { name: 'แอปที่เชื่อมต่อ' })).toHaveCount(0);
  expect((await mcp('list_houses')).status()).toBe(401);

  // The owner sees who used what, never what was read.
  await a.getByRole('button', { name: 'ดูว่าใครใช้ผู้ช่วยตัวไหน' }).click();
  await expect(a.getByText('อ่านบอร์ด')).toBeVisible();
  await expect(a.getByText('ผู้ช่วยทดสอบ', { exact: false })).toBeVisible();
});
