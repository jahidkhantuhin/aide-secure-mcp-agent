import { copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { build } from 'esbuild';

await build({
  entryPoints: [
    'src/index.ts',
    ...(process.argv.includes('--stdio') ? ['src/stdio.ts'] : []),
  ],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: [
    '@modelcontextprotocol/server',
    '@modelcontextprotocol/server/*',
    'zod',
  ],
  outdir: 'dist',
});
await copyFile(new URL('../LICENSE', import.meta.url), resolve('dist/LICENSE'));
