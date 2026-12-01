import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

test('legacy lesson HTML keeps its inline bridge and receives the active shell adapter', async () => {
  const stored = '<html><body><main id="activity">Lesson</main><script>window.legacyFrameReady = true;</script></body></html>';
  const requests = [];
  const server = await createServer({
    appType: 'custom',
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null }
  });
  try {
    globalThis.window = new EventTarget();
    const { setProfiProfitSupabase } = await server.ssrLoadModule('/src/supabase.ts');
    setProfiProfitSupabase({
      storage: {
        from(bucket) {
          return {
            async download(path) {
              requests.push([bucket, path]);
              return { data: new Blob([stored]), error: null };
            }
          };
        }
      }
    });
    const { packageHTML } = await server.ssrLoadModule('/src/live/api.ts');
    const { default: adapter } = await server.ssrLoadModule('/src/live/lesson-shell-adapter.js?raw');
    const result = await packageHTML('sample/lesson.html');
    assert.deepEqual(requests, [['classroom-lessons', 'sample/lesson.html']]);
    assert.ok(result.startsWith(stored.replace('</body></html>', '')));
    assert.ok(result.includes(adapter));
    assert.ok(result.endsWith('</script></body></html>'));
  } finally {
    delete globalThis.window;
    await server.close();
  }
});
