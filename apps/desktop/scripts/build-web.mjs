import { execFileSync } from 'node:child_process';
import path from 'node:path';

const desktopRoot = path.resolve(import.meta.dirname, '..');
const webRoot = path.resolve(desktopRoot, '..', 'web');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

execFileSync(npmCmd, ['run', 'build'], {
  cwd: webRoot,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: {
    ...process.env,
    RECALLIFY_DESKTOP_BUILD: '1',
  },
});

execFileSync(process.execPath, [path.join(desktopRoot, 'scripts', 'stage-web.mjs')], {
  stdio: 'inherit',
});
