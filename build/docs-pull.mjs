// Keeps .app/ a current copy of the app repository's user guide, so a local
// `npm run build` (which is also the VPN deploy) includes the docs. Runs as
// npm's prebuild step.
//
// It is a sparse, blob-less clone: only docs/user-guide/ is checked out, and
// the history comes without old file contents, which is all the build needs
// to date each page by its last commit.
//
// Pages has already fetched all branches. Locally, keep the last checkout
// available offline. An explicit DOCS_SOURCE always wins.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const DIR = '.app';
const REPO = 'https://github.com/Stalagmight/Stalagmight.git';

if (process.env.DOCS_SOURCE) process.exit(0);

const git = (...args) => execFileSync('git', args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' }).trim();

try {
  if (!fs.existsSync(`${DIR}/.git`)) {
    console.log(`[docs] cloning the user guide from ${REPO} into ${DIR}/`);
    git('clone', '--quiet', '--filter=blob:none', '--sparse', REPO, DIR);
    git('-C', DIR, 'sparse-checkout', 'set', 'docs/user-guide');
  } else if (!process.env.GITHUB_ACTIONS) {
    git('-C', DIR, 'fetch', '--quiet', 'origin');
  }

  // PR #985 landed on the release branch first. Check the new articles
  // themselves so a squash merge into master also works.
  const articles = [
    'gas-reach-and-reserves', 'inclination-and-north-reference',
    'loop-closures-and-adjustment', 'speleodb-editing-and-offline-copies',
    'workspace-modes-and-read-only',
  ].map(name => `docs/user-guide/concepts/${name}.md`);
  const files = git('-C', DIR, 'ls-tree', '--name-only', 'origin/master', '--', ...articles).split('\n');
  const branch = articles.every(file => files.includes(file)) ? 'master' : 'release/0.6.0';
  git('-C', DIR, 'switch', '--quiet', branch);
  git('-C', DIR, 'merge', '--quiet', '--ff-only', `origin/${branch}`);
  console.log(`[docs] using ${branch}`);
} catch (err) {
  if (process.env.CI) throw err;
  console.warn(`[docs] could not update ${DIR}/ (${(err.stderr || err.message).trim().split('\n').pop()}); building with what is there`);
}
