import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const assetsDir = path.resolve(import.meta.dirname, '..', 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(size, renderPixel) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = renderPixel(x, y, size);
      const idx = rowStart + 1 + x * 4;
      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function blend(bg, fg, alpha) {
  const a = Math.max(0, Math.min(1, alpha));
  return [
    clamp(bg[0] * (1 - a) + fg[0] * a),
    clamp(bg[1] * (1 - a) + fg[1] * a),
    clamp(bg[2] * (1 - a) + fg[2] * a),
    clamp(Math.max(bg[3], a * 255)),
  ];
}

function drawRecallifyIcon(x, y, size) {
  // Normalized coordinates [-1, 1]
  const nx = (x + 0.5) / size * 2 - 1;
  const ny = (y + 0.5) / size * 2 - 1;

  // Rounded rectangle SDF
  const half = 0.86;
  const radius = 0.24;
  const dx = Math.max(Math.abs(nx) - (half - radius), 0);
  const dy = Math.max(Math.abs(ny) - (half - radius), 0);
  const dist = Math.hypot(dx, dy) - radius;
  const aa = 2.5 / size;

  if (dist > aa) return [0, 0, 0, 0];
  const tileAlpha = dist < -aa ? 1 : 1 - (dist + aa) / (2 * aa);

  // Deep navy gradient base (#0E1B34 -> #1E3668)
  const t = (nx + 1) * 0.25 + (ny + 1) * 0.25;
  let color = [
    clamp(14 + 18 * t),
    clamp(27 + 29 * t),
    clamp(52 + 52 * t),
    clamp(tileAlpha * 255),
  ];

  // Subtle top accent border highlight
  if (dist > -0.05) {
    color = blend(color, [96, 165, 250], 0.22 * tileAlpha);
  }

  // Geometric lens / capture frame in center
  const frameX = Math.abs(nx);
  const frameY = Math.abs(ny);
  const inFrame =
    frameX <= 0.44 &&
    frameY <= 0.44 &&
    (frameX >= 0.31 || frameY >= 0.31) &&
    (frameX >= 0.16 && frameY >= 0.16);
  if (inFrame) {
    color = blend(color, [255, 255, 255], 0.94 * tileAlpha);
  }

  // Bright blue 4-point AI spark diamond in center
  const spark = Math.abs(nx) * 0.8 + Math.abs(ny) * 0.8;
  const star = Math.pow(Math.abs(nx), 0.65) + Math.pow(Math.abs(ny), 0.65);
  if (star < 0.38 || spark < 0.18) {
    const coreGlow = star < 0.22 ? [147, 197, 253] : [47, 111, 235];
    color = blend(color, coreGlow, 0.98 * tileAlpha);
  }

  return color;
}

function createIco(pngBuffersWithSizes) {
  const count = pngBuffersWithSizes.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(count, 4);

  const entries = [];
  let offset = 6 + count * 16;
  for (const { size, buffer } of pngBuffersWithSizes) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(buffer.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += buffer.length;
    entries.push(entry);
  }

  return Buffer.concat([header, ...entries, ...pngBuffersWithSizes.map((p) => p.buffer)]);
}

const png256 = encodePng(256, drawRecallifyIcon);
const png64 = encodePng(64, drawRecallifyIcon);
const png32 = encodePng(32, drawRecallifyIcon);

fs.writeFileSync(path.join(assetsDir, 'icon.png'), png256);
fs.writeFileSync(
  path.join(assetsDir, 'icon.ico'),
  createIco([
    { size: 256, buffer: png256 },
    { size: 64, buffer: png64 },
    { size: 32, buffer: png32 },
  ])
);

console.log('Generated assets/icon.png and assets/icon.ico');
