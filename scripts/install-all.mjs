import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const steps = [
  {
    name: 'Marvel Timeline Scramble (root)',
    cmd: npmCmd,
    args: ['install'],
    cwd: path.join(ROOT, 'Marvel Timeline Scramble'),
  },
  {
    name: 'Marvel Timeline Scramble (server)',
    cmd: npmCmd,
    args: ['install'],
    cwd: path.join(ROOT, 'Marvel Timeline Scramble', 'server'),
  },
  {
    name: 'Marvel Timeline Scramble (client)',
    cmd: npmCmd,
    args: ['install'],
    cwd: path.join(ROOT, 'Marvel Timeline Scramble', 'client'),
  },
  {
    name: 'DOOMSDAY Trivia',
    cmd: npmCmd,
    args: ['install'],
    cwd: path.join(ROOT, 'Trivia', 'Trivia'),
  },
];

for (const step of steps) {
  console.log(`\n==> Installing dependencies for ${step.name}...`);
  const res = spawnSync(step.cmd, step.args, {
    cwd: step.cwd,
    stdio: 'inherit',
    shell: isWin,
  });
  if (res.status !== 0) {
    process.exit(res.status || 1);
  }
}

console.log('\nAll activity dependencies installed successfully.');
