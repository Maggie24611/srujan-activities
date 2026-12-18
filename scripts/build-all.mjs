import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function resolveViteBin(cwd) {
  try {
    const req = createRequire(path.join(cwd, 'package.json'));
    const vitePkgPath = req.resolve('vite/package.json');
    const vitePkg = JSON.parse(fs.readFileSync(vitePkgPath, 'utf8'));
    const binRel = typeof vitePkg.bin === 'string' ? vitePkg.bin : vitePkg.bin?.vite;
    if (!binRel) return null;
    const resolved = path.resolve(path.dirname(vitePkgPath), binRel);
    return fs.existsSync(resolved) ? resolved : null;
  } catch {
    return null;
  }
}

function runNpmInstall(cwd, name, includeDev = true) {
  console.log(`\n==> Installing dependencies for ${name}...`);
  const installEnv = { ...process.env };
  delete installEnv.NODE_ENV;
  const args = ['install', includeDev ? '--include=dev' : '--omit=dev', '--no-audit', '--no-fund'];
  const res = spawnSync(npmCmd, args, {
    cwd,
    env: installEnv,
    stdio: 'inherit',
    shell: isWin,
  });
  if (res.status !== 0) {
    throw new Error(`npm install failed for ${name} (exit code ${res.status ?? 1}).`);
  }
}

const serverDir = path.join(ROOT, 'Marvel Timeline Scramble', 'server');
if (fs.existsSync(path.join(serverDir, 'package.json')) && !fs.existsSync(path.join(serverDir, 'node_modules'))) {
  runNpmInstall(serverDir, 'Marvel Timeline Scramble (server)', false);
}

const builds = [
  {
    name: 'Marvel Timeline Scramble',
    cwd: path.join(ROOT, 'Marvel Timeline Scramble', 'client'),
    distDir: path.join(ROOT, 'Marvel Timeline Scramble', 'client', 'dist'),
    publicSubdir: 'timeline',
    base: '/timeline/',
  },
  {
    name: 'DOOMSDAY Trivia',
    cwd: path.join(ROOT, 'Trivia', 'Trivia'),
    distDir: path.join(ROOT, 'Trivia', 'Trivia', 'dist'),
    publicSubdir: 'trivia',
    base: '/trivia/',
  },
];

for (const item of builds) {
  const pkgJsonPath = path.join(item.cwd, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) {
    throw new Error(
      `Missing ${pkgJsonPath} for ${item.name}. If deploying from Git, ensure Git submodules are initialized.`,
    );
  }

  let viteBin = resolveViteBin(item.cwd);
  if (!viteBin) {
    runNpmInstall(item.cwd, item.name, true);
    viteBin = resolveViteBin(item.cwd);
  }

  if (!viteBin) {
    throw new Error(`Unable to resolve Vite CLI for ${item.name} in ${item.cwd} after installing dependencies.`);
  }

  console.log(`\n==> Building ${item.name} (VITE_BASE_PATH=${item.base})...`);
  execFileSync(process.execPath, [viteBin, 'build'], {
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
