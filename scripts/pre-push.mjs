import { spawnSync } from 'node:child_process';
import {
  closeSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const root = process.cwd();
const stagedLockfile = process.argv.includes('--staged-lockfile');
const refs = stagedLockfile
  ? []
  : readFileSync(0, 'utf8').trim().split(/\r?\n/).filter(Boolean);
const checked = new Set();

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error(
      `${command} exited with status ${result.status ?? result.signal}`,
    );
  return result.stdout;
}

function gitObject(args) {
  return run('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
}

function verifySnapshot(object, lockfileOnly = false) {
  const directory = mkdtempSync(join(tmpdir(), 'aide-pre-push-'));
  const source = join(directory, 'source');
  const archive = join(directory, 'commit.tar');
  try {
    mkdirSync(source);
    run('git', ['archive', '--format=tar', '-o', archive, object]);
    const archiveInput = openSync(archive, 'r');
    try {
      run('tar', ['-xf', '-'], {
        cwd: source,
        stdio: [archiveInput, 'inherit', 'inherit'],
      });
    } finally {
      closeSync(archiveInput);
    }
    const project =
      basename(root)
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '')
        .replace(/^[^a-z0-9]+/, '') || 'aide-secure-mcp-agent';
    const options = {
      cwd: source,
      shell: process.platform === 'win32',
      env: {
        ...process.env,
        HUSKY: '0',
        COMPOSE_PROJECT_NAME: process.env.COMPOSE_PROJECT_NAME ?? project,
      },
    };
    const install = ['install', '--frozen-lockfile'];
    if (lockfileOnly) install.push('--lockfile-only');
    const commands = lockfileOnly ? [install] : [install, ['check']];
    for (const args of commands) {
      if (process.platform === 'win32')
        run('pnpm ' + args.join(' '), [], options);
      else run('pnpm', args, options);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
  }
}

try {
  if (stagedLockfile) {
    verifySnapshot(gitObject(['write-tree']), true);
  }
  for (const ref of refs) {
    const [name, object] = ref.split(/\s+/);
    if (!/^[a-f0-9]{40}$|^[a-f0-9]{64}$/.test(object ?? ''))
      throw new Error('Unexpected Git pre-push ref record.');
    if (/^0+$/.test(object)) continue;
    const commit = gitObject([
      'rev-parse',
      '--verify',
      '--end-of-options',
      object + '^{commit}',
    ]);
    if (checked.has(commit)) continue;
    checked.add(commit);

    console.log(
      `Checking ${name} at ${commit.slice(0, 12)} in a clean snapshot`,
    );
    verifySnapshot(commit);
  }
} catch (error) {
  console.error(
    `${stagedLockfile ? 'Staged lockfile' : 'Pre-push'} verification failed. ${error.message}`,
  );
  process.exitCode = 1;
}
