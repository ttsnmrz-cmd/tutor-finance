import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { assertPublished, manifest } from '../scripts/production-smoke.mjs';

test('rejects empty HTTP 200, incorrect MIME and altered bodies', async t => {
  const body = Buffer.from('window.appReady = true;');
  const server = createServer((request, response) => {
    response.setHeader('content-type', request.url === '/mime' ? 'text/html' : 'application/javascript');
    if (request.url === '/empty') return response.end();
    if (request.url === '/changed') return response.end('different body');
    const encoding = request.headers['accept-encoding'];
    if (encoding === 'gzip') {
      response.setHeader('content-encoding', encoding);
      return response.end(gzipSync(body));
    }
    if (encoding === 'br') {
      response.setHeader('content-encoding', encoding);
      return response.end(brotliCompressSync(body));
    }
    response.end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  await assert.rejects(assertPublished(origin + '/empty', body, 'js', 'gzip'), /HTTP 200 with an empty body/);
  await assert.rejects(assertPublished(origin + '/mime', body, 'js', 'identity'), /unexpected MIME/);
  await assert.rejects(assertPublished(origin + '/changed', body, 'js', 'identity'), /SHA-256 mismatch/);
  for (const encoding of ['gzip', 'br', 'identity']) {
    await assertPublished(origin + '/ok', body, 'js', encoding);
  }
});

test('manifest includes startup bundles and dynamically loaded System Health', async () => {
  const paths = [...(await manifest()).keys()];
  assert.ok(paths.some(path => path.startsWith('/legacy/classroom-assets/classroom')));
  assert.ok(paths.some(path => path.startsWith('/legacy/js/system-health.js?')));
});
