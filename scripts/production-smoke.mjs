import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const origin = 'https://profiprofit.com';
const encodings = ['gzip', 'br', 'identity'];
const mime = {
  html: /^text\/html$/i,
  css: /^text\/css$/i,
  js: /^(?:application|text)\/(?:x-)?(?:javascript|ecmascript)$/i,
};
const publishedBlob = path => execFileSync('git', ['show', 'HEAD:' + path], { maxBuffer: 8 * 1024 * 1024 });
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export async function assertPublished(url, expected, type, encoding) {
  const name = `${new URL(url).pathname} [${encoding}]`;
  const response = await fetch(url, {
    headers: { 'Accept-Encoding': encoding },
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, 200, `${name}: HTTP ${response.status}`);
  const body = Buffer.from(await response.arrayBuffer());
  assert.ok(body.length > 0, `${name}: HTTP 200 with an empty body`);
  const contentType = response.headers.get('content-type')?.split(';')[0].trim() ?? '';
  assert.match(contentType, mime[type], `${name}: unexpected MIME ${contentType}`);
  assert.ok(sha256(body) === sha256(expected), `${name}: SHA-256 mismatch`);
}

export async function manifest() {
  const index = publishedBlob('index.html');
  const fallback = publishedBlob('404.html');
  assert.deepEqual(index, fallback, 'Root entry points differ');
  const assets = new Map([['/', { bytes: index, type: 'html' }], ['/404.html', { bytes: fallback, type: 'html' }]]);
  const paths = /["'](\/legacy\/[\w./-]+\.(?:js|css)(?:\?[^"'\s]+)?)["']/g;
  async function addFrom(content) {
    for (const [, url] of content.toString().matchAll(paths)) {
      if (assets.has(url)) continue;
      const path = new URL(url, origin).pathname;
      const type = path.split('.').at(-1);
      const bytes = publishedBlob(path.slice(1));
      assert.ok(bytes.length > 0, `Empty source asset: ${path}`);
      assets.set(url, { bytes, type });
      // Follow literal URLs in script loaders, using the same query string as browsers.
      if (type === 'js') await addFrom(bytes);
    }
  }
  await addFrom(index);
  assert.ok([...assets.keys()].some(path => /\/app(?:\.[\w-]+)?\.js\?/.test(path)), 'App entry missing from manifest');
  return assets;
}

async function main() {
  const assets = [...await manifest()];
  const failures = [];
  for (let offset = 0; offset < assets.length; offset += 4) {
    const results = await Promise.allSettled(assets.slice(offset, offset + 4).flatMap(([path, { bytes, type }]) =>
      encodings.map(encoding => assertPublished(origin + path, bytes, type, encoding))));
    failures.push(...results.filter(result => result.status === 'rejected').map(result => result.reason.message));
  }
  if (failures.length) throw new Error(failures.join('\n'));
  console.log(`Verified ${assets.length} public URLs across gzip, br and identity`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
