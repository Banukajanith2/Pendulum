// Usage: npm run deploy
// Builds the game and publishes dist/ to the `gh-pages` branch, which GitHub Pages
// serves at https://banukajanith2.github.io/Pendulum/ (usually live within a minute).
// The branch holds only the built site: each deploy replaces it with one fresh commit.
import { execFileSync, execSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// git runs directly (arguments stay intact); the build is one fixed shell command.
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...opts });
const out = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', ...opts }).trim();

const remote = out('git', ['remote', 'get-url', 'origin']);
const sha = out('git', ['rev-parse', '--short', 'HEAD']);
if (out('git', ['status', '--porcelain'])) console.warn('Note: you have uncommitted changes; they are included in this deploy.');

console.log('Building...');
execSync('npm run build', { stdio: 'inherit' });
writeFileSync('dist/.nojekyll', ''); // serve files as they are (no Jekyll processing)

const dir = mkdtempSync(join(tmpdir(), 'pendulum-deploy-'));
try {
  cpSync('dist', dir, { recursive: true });
  // Byte-for-byte: no line-ending conversion of the built files.
  const git = (...args) => run('git', ['-c', 'core.autocrlf=false', ...args], { cwd: dir });
  git('init', '-q', '-b', 'gh-pages');
  git('add', '-A');
  git('commit', '-q', '-m', `Deploy ${sha}`);
  console.log('Publishing to gh-pages...');
  git('push', '-q', '--force', remote, 'gh-pages');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`Deployed ${sha}. Live shortly at https://banukajanith2.github.io/Pendulum/`);
