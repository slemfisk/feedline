import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const publicDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(publicDir, { recursive: true });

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

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawIcon(size, safeMarginRatio = 0.0) {
  const buf = Buffer.alloc(size * size * 4);
  const bgR = 11, bgG = 11, bgB = 15;
  for (let i = 0; i < size * size; i++) {
    buf[i * 4] = bgR;
    buf[i * 4 + 1] = bgG;
    buf[i * 4 + 2] = bgB;
    buf[i * 4 + 3] = 255;
  }

  const paintCircle = (cx, cy, r, cr, cg, cb, ca = 1) => {
    const minX = Math.max(0, Math.floor(cx - r - 1));
    const maxX = Math.min(size - 1, Math.ceil(cx + r + 1));
    const minY = Math.max(0, Math.floor(cy - r - 1));
    const maxY = Math.min(size - 1, Math.ceil(cy + r + 1));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dist = Math.hypot(x - cx, y - cy);
        if (dist <= r + 0.75) {
          const alpha = Math.max(0, Math.min(1, r + 0.75 - dist)) * ca;
          const idx = (y * size + x) * 4;
          buf[idx] = Math.round(buf[idx] * (1 - alpha) + cr * alpha);
          buf[idx + 1] = Math.round(buf[idx + 1] * (1 - alpha) + cg * alpha);
          buf[idx + 2] = Math.round(buf[idx + 2] * (1 - alpha) + cb * alpha);
        }
      }
    }
  };

  const scale = size * (1 - safeMarginRatio * 2);
  const offset = size * safeMarginRatio;
  const stroke = Math.max(2, scale * 0.042);

  const waves = [
    { yNorm: 0.36, color: [139, 92, 246] },
    { yNorm: 0.50, color: [167, 139, 250] },
    { yNorm: 0.64, color: [196, 181, 253] },
  ];

  const steps = Math.max(120, size);
  for (const wave of waves) {
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const x = offset + scale * (0.22 + 0.56 * t);
      const y = offset + scale * (wave.yNorm + 0.055 * Math.sin(t * Math.PI * 3));
      paintCircle(x, y, stroke, wave.color[0], wave.color[1], wave.color[2], 1);
    }
  }

  return encodePng(size, size, buf);
}

fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), drawIcon(192, 0.05));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), drawIcon(512, 0.05));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), drawIcon(512, 0.16));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), drawIcon(180, 0.08));
console.log('Generated Feedline PWA PNG icons.');
