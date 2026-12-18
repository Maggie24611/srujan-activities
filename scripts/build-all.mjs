import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');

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
    distDir: path.join(ROOT, 'Marvel Timeline Scramble', 'client', 'dist'),
    publicSubdir: 'timeline',
    base: '/timeline/',
  },
  {
    name: 'DOOMSDAY Trivia',
    cwd: path.join(ROOT, 'Trivia', 'Trivia'),
    viteBin: path.join(ROOT, 'Trivia', 'Trivia', 'node_modules', 'vite', 'bin', 'vite.js'),
    distDir: path.join(ROOT, 'Trivia', 'Trivia', 'dist'),
    publicSubdir: 'trivia',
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

console.log('\n==> Assembling unified static bundle in public/...');
fs.rmSync(PUBLIC_DIR, { recursive: true, force: true });
fs.mkdirSync(PUBLIC_DIR, { recursive: true });
fs.cpSync(path.join(ROOT, 'dashboard'), PUBLIC_DIR, { recursive: true });

for (const item of builds) {
  const targetDir = path.join(PUBLIC_DIR, item.publicSubdir);
  fs.cpSync(item.distDir, targetDir, { recursive: true });
}

console.log('\nBoth activity frontends and unified public/ output built successfully.');
