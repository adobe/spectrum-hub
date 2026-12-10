import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

export async function buildComponents({
  srcDir = fileURLToPath(new URL('./src/', import.meta.url)),
  outDir = fileURLToPath(new URL('./dist/', import.meta.url)),
} = {}) {
  await build({
    entryPoints: [resolve(srcDir, 'index.js')],
    outfile: resolve(outDir, 'index.js'),
    bundle: true,
    format: 'esm',
    minify: true,
  });
}

if (import.meta.main) {
  await buildComponents();
}
