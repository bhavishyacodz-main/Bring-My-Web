import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SUPPORTED_NEXT_VERSION = '16.5.3';
export const PATCH_MARKER = 'BringMyWeb WASM code-frame compatibility';

export function normalizeCodeFrameOptions(options = {}) {
  const normalized = { ...options };

  if (typeof normalized.color === 'boolean') {
    if (normalized.color) normalized.color = 'Error';
    else delete normalized.color;
  }

  if (normalized.maxWidth === undefined) delete normalized.maxWidth;
  return normalized;
}

export function patchCodeFrameSource(source) {
  if (source.includes(PATCH_MARKER)) return source;

  const callPattern = /return\s+([^\r\n;]+?)\.codeFrameColumns\(file,\s*location,\s*options\);/;
  const match = source.match(callPattern);
  if (!match) {
    throw new Error(
      'Could not find the expected Next.js codeFrameColumns binding call. Refusing to modify an unknown Next.js build.'
    );
  }

  const replacement = [
    'const normalizedOptions = { ...options };',
    '  if (typeof normalizedOptions.color === \'boolean\') {',
    '    if (normalizedOptions.color) normalizedOptions.color = \'Error\';',
    '    else delete normalizedOptions.color;',
    '  }',
    '  if (normalizedOptions.maxWidth === undefined) delete normalizedOptions.maxWidth;',
    '  /* ' + PATCH_MARKER + ' */',
    '  return ' + match[1] + '.codeFrameColumns(file, location, normalizedOptions);',
  ].join('\n  ');

  return source.replace(callPattern, replacement);
}

export async function applyNextWasmCodeFramePatch() {
  const require = createRequire(import.meta.url);
  const nextEntry = require.resolve('next');
  const nextRoot = resolve(dirname(nextEntry), '../..');
  const packageJsonPath = join(nextRoot, 'package.json');
  const packageJson = JSON.parse(await readFile(packageJsonPath, 'utf8'));

  if (packageJson.version !== SUPPORTED_NEXT_VERSION) {
    throw new Error(
      'BringMyWeb WASM code-frame patch is reviewed for Next.js ' +
        SUPPORTED_NEXT_VERSION +
        '; found ' +
        packageJson.version +
        '. Review the upstream fix before changing this pin.'
    );
  }

  const targetPath = join(nextRoot, 'dist/shared/lib/errors/code-frame.js');
  const source = await readFile(targetPath, 'utf8');
  const patched = patchCodeFrameSource(source);

  if (patched !== source) {
    await writeFile(targetPath, patched, 'utf8');
    process.stdout.write('Applied BringMyWeb Next.js WASM code-frame compatibility patch.\n');
  } else {
    process.stdout.write('BringMyWeb Next.js WASM code-frame compatibility patch already present.\n');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await applyNextWasmCodeFramePatch();
}
