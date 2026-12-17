import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const builds = [
  {
    name: 'Marvel Timeline Scramble',
    cwd: path.join(ROOT, 'Marvel Timeline Scramble', 'client'),
    viteBin: path.join(
      ROOT,
      'Marvel Timeline Scramble',
      'client',
      'node_modules',
      'vite',
      'bin',
      'vite.js',
    ),
    base: '/timeline/',
  },
  {
    name: 'DOOMSDAY Trivia',
    cwd: path.join(ROOT, 'Trivia', 'Trivia'),
    viteBin: path.join(ROOT, 'Trivia', 'Trivia', 'node_modules', 'vite', 'bin', 'vite.js'),
    base: '/trivia/',
  },
];

for (const item of builds) {
  if (!fs.existsSync(item.viteBin)) {
    throw new Error(`Missing Vite binary for ${item.name} at ${item.viteBin}. Run install first.`);
  }
  console.log(`\n==> Building ${item.name} (VITE_BASE_PATH=${item.base})...`);
  execFileSync(process.execPath, [item.viteBin, 'build'], {
    cwd: item.cwd,
    env: {
      ...process.env,
      VITE_BASE_PATH: item.base,
      VITE_API_URL: '',
      VITE_WS_URL: '',
    },
    stdio: 'inherit',
  });
}

console.log('\nBoth activity frontends built successfully.');
