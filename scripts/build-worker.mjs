/**
 * Bundle the hosted worker (worker/index.js + @freebuff/auth) into the Sites build folder.
 * Usage: npm run worker:build
 */
import fs from 'node:fs';
import { build } from 'esbuild';

fs.mkdirSync('freebuff-sites-build', { recursive: true });
await build({
  entryPoints: ['worker/index.js'],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  conditions: ['workerd', 'worker', 'browser'],
  mainFields: ['browser', 'module', 'main'],
  outfile: 'freebuff-sites-build/worker.js',
  logLevel: 'info',
});
