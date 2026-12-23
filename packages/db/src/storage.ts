import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export function getScreenshotStorageDir(): string {
  if (process.env.SCREENSHOT_STORAGE_DIR) {
    return path.resolve(process.cwd(), process.env.SCREENSHOT_STORAGE_DIR);
  }
  if (process.env.VERCEL) {
    return path.join(os.tmpdir(), 'recallify-screenshots');
  }
  return path.resolve(process.cwd(), '.data/screenshots');
}

function resolveSafePath(relativePath: string): string {
  const baseDir = getScreenshotStorageDir();
  const normalized = path.normalize(relativePath).replace(/^([/\\])+/, '');
  const fullPath = path.resolve(baseDir, normalized);
  if (!fullPath.startsWith(baseDir + path.sep) && fullPath !== baseDir) {
    throw new Error('Invalid screenshot path.');
  }
  return fullPath;
}

export async function saveScreenshotFile(
  userId: string,
  captureId: string,
  bytes: Uint8Array,
  mimeType = 'image/png'
): Promise<string> {
  const ext = mimeType.includes('pdf')
    ? 'pdf'
    : mimeType.includes('jpeg') || mimeType.includes('jpg')
      ? 'jpg'
      : mimeType.includes('webp')
        ? 'webp'
        : 'png';

  const relPath = `${userId}/${captureId}.${ext}`;
  const target = resolveSafePath(relPath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, bytes);
  return relPath;
}

export async function readScreenshotFile(
  userId: string,
  relativePath: string
): Promise<{ bytes: Buffer; mimeType: string } | null> {
  const cleaned = relativePath.replace(/^\/+/, '');
  if (!cleaned.startsWith(`${userId}/`)) {
    return null;
  }

  return readFileByRelativePath(cleaned);
}

export async function readFileByRelativePath(
  relativePath: string
): Promise<{ bytes: Buffer; mimeType: string } | null> {
  const cleaned = relativePath.replace(/^\/+/, '');
  try {
    const target = resolveSafePath(cleaned);
    const bytes = await readFile(target);
    const mimeType = cleaned.endsWith('.pdf')
      ? 'application/pdf'
      : cleaned.endsWith('.jpg')
        ? 'image/jpeg'
        : cleaned.endsWith('.webp')
          ? 'image/webp'
          : 'image/png';
    return { bytes, mimeType };
  } catch {
    return null;
  }
}

export async function deleteScreenshotFile(relativePath: string): Promise<void> {
  try {
    const target = resolveSafePath(relativePath);
    await unlink(target);
  } catch {
    // Ignore missing files
  }
}

export function getScreenshotApiUrl(screenshotPath: string | null | undefined): string | null {
  if (!screenshotPath) return null;
  return `/api/screenshots/${screenshotPath}`;
}
