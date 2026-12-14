import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const functions = new URL('../legacy/supabase/functions/', import.meta.url);

function sourceFiles(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), directory);
    return entry.isDirectory() ? sourceFiles(url) : entry.name.endsWith('.ts') ? [url] : [];
  });
}

test('Edge console calls emit only constant diagnostic messages', () => {
  const sources = sourceFiles(functions);
  assert.ok(sources.length > 0);
  for (const source of sources) {
    const text = readFileSync(source, 'utf8');
    for (const call of text.matchAll(/\bconsole\s*\.\s*(?:debug|info|log|warn|error|trace|dir|table)\s*\(/g)) {
      const afterOpen = text.slice(call.index + call[0].length);
      assert.match(afterOpen, /^\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*\)/,
        `Expected a fixed message in ${source.pathname}`);
    }
  }
});
