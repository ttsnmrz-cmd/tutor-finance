const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');
const { join } = require('node:path');

const app = readFileSync(join(__dirname, '../legacy/js/app.js'), 'utf8');
const reserve = readFileSync(join(__dirname, '../legacy/js/native-materials.js'), 'utf8');
const fallbackSource = app.slice(
  app.indexOf('async function loadNativeMaterials()'),
  app.indexOf('// Homework uses the existing public cabinet')
);

function element(hidden = false) {
  return {
    children: [],
    style: {},
    classList: {
      hidden,
      contains() { return this.hidden; },
      add() { this.hidden = true; },
      remove() { this.hidden = false; }
    },
    replaceChildren() { this.children = []; },
    append(...children) { this.children.push(...children); },
    addEventListener() {}
  };
}

function fixture(loadReserveScript) {
  const calls = [];
  const host = element();
  const status = element();
  const fallback = element(true);
  const elements = {
    'teacher-main': element(),
    'tab-materials': element(),
    'classroom-materials-root': element(),
    'native-materials-fallback': fallback,
    'materials-status': status,
    'materials-library': host
  };
  const ctx = vm.createContext({
    URLSearchParams,
    location: { search: '' },
    window: { currentUser: { id: 'teacher' } },
    document: {
      getElementById: id => elements[id],
      createElement: () => element()
    },
    supabaseClient: {
      auth: { async getUser() { return { data: { user: { id: 'teacher' } } }; } },
      from(table) {
        return {
          select() { return this; },
          eq(column, value) { calls.push([table, column, value]); return this; },
          async order() { return { data: [], error: null }; }
        };
      }
    },
    homeworkText: english => english,
    console
  });
  vm.runInContext(fallbackSource, ctx);
  if (loadReserveScript) vm.runInContext(reserve, ctx);
  return { ctx, calls, host, status, fallback };
}

test('React asset failure uses the reserve library with teacher-scoped production tables', async () => {
  const f = fixture(true);
  f.ctx.classroomAssetsFailed();
  await f.ctx.loadIntegratedMaterials();
  assert.deepEqual(f.calls, [
    ['material_sections', 'teacher_id', 'teacher'],
    ['teaching_lesson_plans', 'teacher_id', 'teacher']
  ]);
  assert.equal(f.fallback.classList.hidden, false);
  assert.match(f.status.textContent, /0 папок · 0 материалов/);
  assert.equal(f.host.children.length, 1);
  assert.equal(f.host.children[0].type, 'button');
});

test('if both scripts fail to load, the app still uses its older teacher-scoped reader', async () => {
  const f = fixture(false);
  f.ctx.classroomAssetsFailed();
  await f.ctx.loadIntegratedMaterials();
  assert.deepEqual(f.calls, [
    ['learning_folders', 'teacher_id', 'teacher'],
    ['learning_materials', 'teacher_id', 'teacher']
  ]);
  assert.equal(f.fallback.classList.hidden, false);
  assert.match(f.status.textContent, /0 папок · 0 материалов/);
  assert.equal(f.host.children.length, 0);
});
