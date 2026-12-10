import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {
  mkdir, mkdtemp, readFile, readdir, rm, writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

const buildUrl = new URL('../../deps/swc/components/build.js', import.meta.url);

async function setup(t, files) {
  const root = await mkdtemp(join(tmpdir(), 'spectrum-components-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const srcDir = join(root, 'src');
  const outDir = join(root, 'dist');
  await mkdir(srcDir);
  for (const [path, content] of Object.entries(files)) {
    const file = join(srcDir, path);
    await mkdir(join(file, '..'), { recursive: true });
    await writeFile(file, content);
  }
  assert.ok(existsSync(buildUrl), 'The component build script must exist');
  const { buildComponents } = await import(buildUrl);
  return { srcDir, outDir, build: () => buildComponents({ srcDir, outDir }) };
}

describe('SWC dependency build', () => {
  it('bundles selected components and styles into one JS and one CSS output', async (t) => {
    const { outDir, build } = await setup(t, {
      'index.js': [
        "import './theme.css';",
        "export { first } from './first.js';",
        "export { second } from './second.js';",
      ].join('\n'),
      'theme.css': ':root { --swc-test-color: red; }',
      'shared.js': 'export const registry = new Set();',
      'first.js': "export { registry as first } from './shared.js';",
      'second.js': "export { registry as second } from './shared.js';",
      'unselected/index.js': "throw new Error('Unselected components must not be bundled');",
    });

    await build();

    const components = await import(pathToFileURL(join(outDir, 'index.js')));
    assert.equal(components.first, components.second);
    assert.deepEqual((await readdir(outDir)).sort(), ['index.css', 'index.js']);
    assert.match(await readFile(join(outDir, 'index.css'), 'utf8'), /--swc-test-color:\s*red/);
  });

  it('rebuilds the bundle from the current source entry', async (t) => {
    const { srcDir, outDir, build } = await setup(t, {
      'index.js': 'export const current = "first";',
    });

    await build();
    const output = join(outDir, 'index.js');
    assert.match(await readFile(output, 'utf8'), /first/);

    await writeFile(join(srcDir, 'index.js'), 'export const current = "second";');
    await build();
    const components = await import(pathToFileURL(output));
    assert.equal(components.current, 'second');
    assert.doesNotMatch(await readFile(output, 'utf8'), /first/);
  });

  it('propagates bundling errors without generating an output', async (t) => {
    const { outDir, build } = await setup(t, {
      'index.js': "import './missing.js';",
    });

    await assert.rejects(build(), /Could not resolve/);
    assert.equal(existsSync(join(outDir, 'index.js')), false);
  });
});
