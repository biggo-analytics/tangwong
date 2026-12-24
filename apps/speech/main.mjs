import assert from 'node:assert/strict';
import { once } from 'node:events';
import { load } from './model.mjs';
import { server } from './server.mjs';

// The image build exercises the HTTP stack and the real offline model with synthetic tones only.
async function smoke(http) {
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  try {
    const base = `http://127.0.0.1:${http.address().port}`;
    assert.equal((await (await fetch(`${base}/health`)).json()).ok, true);
    await Promise.all(
      [100, 200, 500, 1000, 1000, 1000, 2000, 10000].map(async (ms, i) => {
        const body = Buffer.alloc(ms * 32);
        for (let j = 0; j < body.length / 2; j++) body.writeInt16LE(1000 * Math.sin((j * (i + 1)) / 16), j * 2);
        const response = await fetch(`${base}/transcribe`, {
          method: 'POST',
          body,
          headers: { 'content-type': 'application/octet-stream' },
        });
        assert.equal(response.status, 200);
        assert.equal(typeof (await response.json()).text, 'string');
      }),
    );
  } finally {
    http.close();
  }
}

// Do not open the port until the local model can accept requests.
const http = server(await load());
if (process.argv.includes('--smoke')) await smoke(http);
else http.listen(8080, '0.0.0.0');
