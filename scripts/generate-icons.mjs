import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const publicDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(publicDir, { recursive: true });

// CRC32 table for valid PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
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
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePNG(width, height, rgbaBuffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgbaBuffer.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, width, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width || y >= width) return;
  const idx = (y * width + x) * 4;
  const alpha = a / 255;
  const inv = 1 - alpha;
  buf[idx] = Math.round(r * alpha + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
  buf[idx + 3] = 255;
}

function drawRoundedRect(buf, size, x0, y0, w, h, radius, color) {
  const [r, g, b, a] = color;
  for (let y = Math.floor(y0); y <= Math.ceil(y0 + h); y++) {
    for (let x = Math.floor(x0); x <= Math.ceil(x0 + w); x++) {
      const dx = Math.max(x0 + radius - x, 0, x - (x0 + w - radius));
      const dy = Math.max(y0 + radius - y, 0, y - (y0 + h - radius));
      const dist = Math.hypot(dx, dy);
      if (dist <= radius + 0.5) {
        const cov = dist <= radius - 0.5 ? 1 : Math.max(0, radius + 0.5 - dist);
        blendPixel(buf, size, x, y, r, g, b, Math.round(a * cov));
      }
    }
  }
}

function drawCircle(buf, size, cx, cy, radius, color) {
  const [r, g, b, a] = color;
  for (let y = Math.floor(cy - radius - 1); y <= Math.ceil(cy + radius + 1); y++) {
    for (let x = Math.floor(cx - radius - 1); x <= Math.ceil(cx + radius + 1); x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= radius + 0.5) {
        const cov = dist <= radius - 0.5 ? 1 : Math.max(0, radius + 0.5 - dist);
        blendPixel(buf, size, x, y, r, g, b, Math.round(a * cov));
      }
    }
  }
}

function drawRing(buf, size, cx, cy, outerR, innerR, color) {
  const [r, g, b, a] = color;
  for (let y = Math.floor(cy - outerR - 1); y <= Math.ceil(cy + outerR + 1); y++) {
    for (let x = Math.floor(cx - outerR - 1); x <= Math.ceil(cx + outerR + 1); x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= outerR + 0.5 && dist >= innerR - 0.5) {
        const covOut = dist <= outerR - 0.5 ? 1 : Math.max(0, outerR + 0.5 - dist);
        const covIn = dist >= innerR + 0.5 ? 1 : Math.max(0, dist - (innerR - 0.5));
        const cov = Math.min(covOut, covIn);
        blendPixel(buf, size, x, y, r, g, b, Math.round(a * cov));
      }
    }
  }
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  // Fill #090D14 background
  for (let i = 0; i < size * size; i++) {
    buf[i * 4] = 9;
    buf[i * 4 + 1] = 13;
    buf[i * 4 + 2] = 20;
    buf[i * 4 + 3] = 255;
  }

  const scale = maskable ? 0.66 : 0.82;
  const pad = (size * (1 - scale)) / 2;
  const box = size * scale;

  // Inner dark surface card (#111925) with subtle violet border (#8B5CF6)
  if (!maskable) {
    drawRoundedRect(buf, size, pad, pad, box, box, box * 0.22, [38, 52, 73, 255]);
    drawRoundedRect(
      buf,
      size,
      pad + size * 0.015,
      pad + size * 0.015,
      box - size * 0.03,
      box - size * 0.03,
      box * 0.2,
      [17, 25, 37, 255]
    );
  }

  // Stylized geometric timeline / evening reflection mark (no text)
  const cx = size / 2;
  const cy = size / 2;
  const s = box;

  // Primary purple ring (#8B5CF6)
  drawRing(buf, size, cx, cy, s * 0.31, s * 0.23, [139, 92, 246, 255]);

  // Vertical timeline bar inside (#EAF2FF)
  drawRoundedRect(
    buf,
    size,
    cx - s * 0.11,
    cy - s * 0.14,
    s * 0.06,
    s * 0.28,
    s * 0.03,
    [234, 242, 255, 255]
  );

  // Two schedule bars (#A78BFA & #22D3EE)
  drawRoundedRect(
    buf,
    size,
    cx - s * 0.01,
    cy - s * 0.13,
    s * 0.16,
    s * 0.055,
    s * 0.027,
    [167, 139, 250, 255]
  );
  drawRoundedRect(
    buf,
    size,
    cx - s * 0.01,
    cy - s * 0.03,
    s * 0.12,
    s * 0.055,
    s * 0.027,
    [34, 211, 238, 255]
  );
  // Completion dot (#34D399)
  drawCircle(buf, size, cx + s * 0.05, cy + s * 0.1, s * 0.045, [52, 211, 153, 255]);

  return encodePNG(size, size, buf);
}

fs.writeFileSync(path.join(publicDir, 'pwa-192x192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(publicDir, 'pwa-512x512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(publicDir, 'pwa-maskable-512x512.png'), renderIcon(512, true));
fs.writeFileSync(path.join(publicDir, 'apple-touch-icon.png'), renderIcon(180, false));

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="16" fill="#090D14"/>
  <rect x="6" y="6" width="52" height="52" rx="12" fill="#111925" stroke="#263449" stroke-width="1.5"/>
  <circle cx="32" cy="32" r="16" stroke="#8B5CF6" stroke-width="4"/>
  <rect x="24" y="23" width="4" height="18" rx="2" fill="#EAF2FF"/>
  <rect x="31" y="24" width="10" height="3.5" rx="1.75" fill="#A78BFA"/>
  <rect x="31" y="30.5" width="8" height="3.5" rx="1.75" fill="#22D3EE"/>
  <circle cx="35" cy="38.5" r="2.75" fill="#34D399"/>
</svg>
`;
fs.writeFileSync(path.join(publicDir, 'favicon.svg'), svg);
console.log('Generated PWA icons and favicon.svg in public/');
