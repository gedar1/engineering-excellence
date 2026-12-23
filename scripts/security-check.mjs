import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const forbiddenPath =
  /(^|\/)(?:\.env(?:\..*)?|.*\.(?:sqlite|sqlite-(?:wal|shm)|db|db-(?:wal|shm)|pem|key)|(?:secrets?|coverage|dist|node_modules|eval\/reports))(?:\/|$)/i;
const secretPatterns = [
  /AKIA[0-9A-Z]{16}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /gh[pousr]_[A-Za-z0-9_]{20,}/,
  /(?:password|secret|token|api[_-]?key)\s*=\s*["'][^"'\n]{8,}["']/i,
];

function trackedFiles() {
  const output = execFileSync('git', ['ls-files', '-z'], { cwd: root });
  return output.toString('utf8').split('\0').filter(Boolean);
}

function assertIgnored(path) {
  try {
    execFileSync('git', ['check-ignore', '--no-index', '--quiet', '--', path], {
      cwd: root,
      stdio: 'ignore',
    });
  } catch {
    throw new Error(`Expected path to be ignored: ${path}`);
  }
}

const files = trackedFiles();
const trackedForbidden = files.filter(
  (file) => file !== '.env.example' && forbiddenPath.test(file),
);
if (trackedForbidden.length > 0) {
  throw new Error(`Forbidden tracked paths: ${trackedForbidden.join(', ')}`);
}

for (const file of files) {
  const content = readFileSync(`${root}/${file}`, 'utf8');
  if (secretPatterns.some((pattern) => pattern.test(content))) {
    throw new Error(`Potential secret detected in tracked file: ${file}`);
  }
}

for (const path of [
  '.env',
  '.env.local',
  'data/questions.sqlite',
  'data/questions.sqlite-wal',
  'eval/reports/report.json',
  'dist/index.js',
  'node_modules/example.js',
  'secrets/provider.pem',
]) {
  assertIgnored(path);
}

try {
  execFileSync(
    'git',
    ['check-ignore', '--no-index', '--quiet', '--', '.env.example'],
    {
      cwd: root,
      stdio: 'ignore',
    },
  );
  throw new Error('Expected .env.example to remain trackable');
} catch (error) {
  if (
    error instanceof Error &&
    error.message === 'Expected .env.example to remain trackable'
  ) {
    throw error;
  }
}

console.log(`Security check passed for ${files.length} tracked files`);
