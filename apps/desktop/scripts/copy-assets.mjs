import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const assetsDir = path.join(root, 'assets');
const distDir = path.join(root, 'dist');

if (!fs.existsSync(path.join(assetsDir, 'icon.ico')) || !fs.existsSync(path.join(assetsDir, 'icon.png'))) {
  execFileSync(process.execPath, [path.join(root, 'scripts', 'generate-icon.mjs')], { stdio: 'inherit' });
}

fs.mkdirSync(distDir, { recursive: true });
fs.copyFileSync(path.join(root, 'src', 'overlay.html'), path.join(distDir, 'overlay.html'));
console.log('Copied overlay.html to dist/');
