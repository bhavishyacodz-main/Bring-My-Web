import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

// Force Next.js through the same WASM binding path used on Android/Termux.
process.env.NEXT_TEST_WASM = '1';
process.env.NEXT_PRIVATE_TERMINAL_COLUMNS = '';

const require = createRequire(import.meta.url);
// Resolve the locked WASM dependency to an absolute path. Next 16.5.3's
// loader otherwise treats package names as filesystem URLs and may attempt
// runtime downloads even if the package is present.
process.env.NEXT_TEST_WASM_DIR = dirname(require.resolve('@next/swc-wasm-nodejs/wasm.js'));
const nextRoot = resolve(dirname(require.resolve('next')), '../..');
const swc = require(join(nextRoot, 'dist/build/swc'));
const bindings = await swc.loadBindings(true);

assert.equal(
  bindings.isWasm,
  true,
  'The regression test must exercise the WASM binding, not the native binding.',
);

const codeFrameModule = require(
  join(nextRoot, 'dist/shared/lib/errors/code-frame.js'),
);
const source = 'const answer = 42;\n';

const cases = [
  {
    name: 'dev overlay boolean true with undefined maxWidth',
    location: { start: { line: 1, column: 7 } },
    options: { color: true, maxWidth: undefined },
  },
  {
    name: 'dev overlay boolean false with undefined maxWidth',
    location: { start: { line: 1, column: 7 } },
    options: { color: false, maxWidth: undefined },
  },
  {
    name: 'TypeScript diagnostic boolean true',
    location: { start: { line: 1, column: 7 } },
    options: { color: true },
  },
  {
    name: 'jsconfig diagnostic message and boolean color',
    location: { start: { line: 1 } },
    options: { message: 'Invalid configuration', color: true },
  },
];

for (const testCase of cases) {
  const frame = codeFrameModule.codeFrameColumns(
    source,
    testCase.location,
    testCase.options,
  );
  assert.equal(typeof frame, 'string', testCase.name + ' must render a code frame');
  assert.match(frame, /answer/, testCase.name + ' must retain the source excerpt');
}

process.stdout.write(
  'Passed ' + cases.length + ' Next.js 16.5.3 WASM code-frame regression cases.\n',
);
