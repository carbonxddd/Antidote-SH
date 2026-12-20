import assert from 'node:assert/strict';
import test from 'node:test';
import { withAntidoteTestServer } from './testServerHelper.ts';

test('Express /mcp sliding-window rate limiter enforces 60 req/min limit and returns HTTP 429 on request 61', async () => {
  await withAntidoteTestServer(
    async (baseUrl) => {
      for (let i = 1; i <= 60; i++) {
        const res = await fetch(`${baseUrl}/mcp`);
        assert.equal(res.status, 200, `Request ${i} should succeed (got ${res.status})`);
        assert.equal(res.headers.get('x-ratelimit-limit'), '60');
        assert.equal(res.headers.get('x-ratelimit-remaining'), String(60 - i));
      }

      const blocked = await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 61, method: 'ping' }),
      });
      assert.equal(blocked.status, 429, '61st request within window must return HTTP 429');
      assert.equal(blocked.headers.get('x-ratelimit-remaining'), '0');
      assert.ok(Number(blocked.headers.get('retry-after')) >= 1);

      const payload = (await blocked.json()) as {
        jsonrpc: string;
        error?: { code: number; message: string };
      };
      assert.equal(payload.jsonrpc, '2.0');
      assert.equal(payload.error?.code, -32000);
      assert.match(payload.error?.message ?? '', /Rate limit exceeded/i);
    },
    { forceNew: true }
  );
});
