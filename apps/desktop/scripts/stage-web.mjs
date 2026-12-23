import fs from 'node:fs';
import path from 'node:path';

const desktopRoot = path.resolve(import.meta.dirname, '..');
const repoRoot = path.resolve(desktopRoot, '..', '..');
const webRoot = path.join(repoRoot, 'apps', 'web');
const standaloneSrc = path.join(webRoot, '.next', 'standalone');
const staticSrc = path.join(webRoot, '.next', 'static');
const publicSrc = path.join(webRoot, 'public');
const targetRoot = path.join(desktopRoot, 'resources', 'web-standalone');

if (!fs.existsSync(path.join(standaloneSrc, 'apps', 'web', 'server.js'))) {
  throw new Error(
    `Missing Next.js standalone build at ${standaloneSrc}. Run "npm run build --workspace=apps/web" first.`
  );
}

fs.rmSync(targetRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 });
fs.mkdirSync(targetRoot, { recursive: true });

// Dereference workspace junctions/symlinks so electron-builder packages everything cleanly
fs.cpSync(standaloneSrc, targetRoot, { recursive: true, dereference: true });

const targetWebDir = path.join(targetRoot, 'apps', 'web');
const targetNextStatic = path.join(targetWebDir, '.next', 'static');
if (fs.existsSync(staticSrc)) {
  fs.cpSync(staticSrc, targetNextStatic, { recursive: true, dereference: true });
}
if (fs.existsSync(publicSrc)) {
  fs.cpSync(publicSrc, path.join(targetWebDir, 'public'), { recursive: true, dereference: true });
}

// Never bundle developer secrets (.env.local) inside distributed desktop binaries
for (const secretFile of ['.env', '.env.local', '.env.production.local']) {
  const candidate1 = path.join(targetRoot, secretFile);
  const candidate2 = path.join(targetWebDir, secretFile);
  if (fs.existsSync(candidate1)) fs.rmSync(candidate1, { force: true });
  if (fs.existsSync(candidate2)) fs.rmSync(candidate2, { force: true });
}

console.log(`Staged Next.js standalone server into ${targetRoot}`);
