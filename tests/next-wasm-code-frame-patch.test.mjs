import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PATCH_MARKER,
  normalizeCodeFrameOptions,
  patchCodeFrameSource,
} from '../scripts/patch-next-wasm-code-frame.mjs';

const original = [
  '"use strict";',
  'function codeFrameColumns(file, location, options = {}) {',
  '  if (options.maxWidth === undefined) {',
  '    options.maxWidth = process.stdout.columns ?? undefined;',
  '  }',
  '  return (0, _swc.getBindingsSync)().codeFrameColumns(file, location, options);',
  '}',
  '',
].join('\n');

test('maps boolean color=true to the WASM enum variant and omits undefined width', () => {
  assert.deepEqual(
    normalizeCodeFrameOptions({ color: true, maxWidth: undefined, message: 'problem' }),
    { color: 'Error', message: 'problem' },
  );
});

test('omits color=false so Rust applies its default None variant', () => {
  assert.deepEqual(normalizeCodeFrameOptions({ color: false, maxWidth: undefined }), {});
});

test('preserves explicit enum strings and numeric widths', () => {
  assert.deepEqual(
    normalizeCodeFrameOptions({ color: 'Warning', maxWidth: 88 }),
    { color: 'Warning', maxWidth: 88 },
  );
});

test('patches the Next.js binding call and is idempotent', () => {
  const patched = patchCodeFrameSource(original);
  assert.notEqual(patched, original);
  assert.match(patched, /normalizedOptions\.color = 'Error'/);
  assert.match(patched, /delete normalizedOptions\.color/);
  assert.match(patched, /delete normalizedOptions\.maxWidth/);
  assert.match(patched, new RegExp(PATCH_MARKER));
  assert.match(patched, /codeFrameColumns\(file, location, normalizedOptions\)/);
  assert.equal(patchCodeFrameSource(patched), patched);
});

test('fails closed when the installed Next.js source has an unknown shape', () => {
  assert.throws(() => patchCodeFrameSource('function codeFrameColumns() {}'), /Refusing to modify/);
});
