import { copyFileSync, mkdtempSync, renameSync, rmSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const cabin = join(root, 'vendor', 'christmas-cabin');
const output = join(root, 'public', 'winter-cabin');
const vite = join(cabin, 'node_modules', 'vite', 'bin', 'vite.js');
const tsc = join(cabin, 'node_modules', 'typescript', 'bin', 'tsc');
if (!existsSync(vite) || !existsSync(tsc)) {
  throw new Error('Install the cabin dependencies with npm ci --prefix vendor/christmas-cabin.');
}

function run(script, args) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: cabin, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Cabin build failed.');
}

run(tsc, ['--noEmit']);
const staging = mkdtempSync(join(root, '.winter-cabin-'));
const build = join(staging, 'build');
const previous = join(staging, 'previous');
try {
  run(vite, ['build', '--mode', 'papertrails', '--outDir', build]);
  copyFileSync(join(cabin, 'LICENSE'), join(build, 'LICENSE'));
  copyFileSync(join(cabin, 'README.md'), join(build, 'CREDITS.md'));
  if (existsSync(output)) renameSync(output, previous);
  try {
    renameSync(build, output);
  } catch (error) {
    if (existsSync(previous)) renameSync(previous, output);
    throw error;
  }
} finally {
  rmSync(staging, { recursive: true, force: true });
}
