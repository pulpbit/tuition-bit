// One-off generator for the PWA icons. Run with: node scripts/icon-gen.cjs
// Produces icon-192.png, icon-512.png, apple-touch-icon.png and favicon-32.png
// with no external dependencies (raw RGBA -> zlib -> PNG).
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'public');

const crcTable = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i += 1) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// 0..1 coverage for a point.
function insideRoundedSquare(x, y, S, inset, radius) {
  const half = S / 2 - inset;
  const qx = Math.abs(x - S / 2) - (half - radius);
  const qy = Math.abs(y - S / 2) - (half - radius);
  const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
  return d <= 0;
}

function insidePolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function nearSegment(x, y, ax, ay, bx, by, halfWidth) {
  const vx = bx - ax;
  const vy = by - ay;
  const t = clamp01(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy || 1));
  const dx = x - (ax + vx * t);
  const dy = y - (ay + vy * t);
  return Math.hypot(dx, dy) <= halfWidth;
}

function render(size) {
  const S = size;
  const px = Buffer.alloc(S * S * 4);
  const samples = 3;
  const radius = S * 0.225;
  const inset = S * 0.02;

  // Mortarboard (diamond) and base (trapezoid), tuned for a 512 canvas.
  const cap = [
    [0.5 * S, 0.285 * S],
    [0.795 * S, 0.435 * S],
    [0.5 * S, 0.585 * S],
    [0.205 * S, 0.435 * S],
  ];
  const base = [
    [0.33 * S, 0.53 * S],
    [0.67 * S, 0.53 * S],
    [0.665 * S, 0.7 * S],
    [0.335 * S, 0.7 * S],
  ];

  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      let bgHits = 0;
      let capHits = 0;
      let baseHits = 0;
      let tasselHits = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const fx = x + (sx + 0.5) / samples;
          const fy = y + (sy + 0.5) / samples;
          if (insideRoundedSquare(fx, fy, S, inset, radius)) bgHits += 1;
          if (insidePolygon(fx, fy, cap)) capHits += 1;
          if (insidePolygon(fx, fy, base)) baseHits += 1;
          const inTassel = nearSegment(fx, fy, 0.755 * S, 0.45 * S, 0.755 * S, 0.655 * S, 0.017 * S)
            || Math.hypot(fx - 0.755 * S, fy - 0.685 * S) <= 0.035 * S;
          if (inTassel) tasselHits += 1;
        }
      }

      const total = samples * samples;
      const bg = bgHits / total;
      const white = Math.max(capHits, Math.max(baseHits, tasselHits)) / total;
      const offset = (y * S + x) * 4;

      if (bg <= 0) {
        px[offset + 3] = 0;
        continue;
      }

      // Diagonal indigo gradient, matching brand-400 -> brand-700.
      const t = clamp01((x + y) / (2 * S));
      let r = lerp(129, 67, t);
      let g = lerp(140, 56, t);
      let b = lerp(248, 202, t);

      // White cap over the gradient.
      r = lerp(r, 255, white);
      g = lerp(g, 255, white);
      b = lerp(b, 255, white);

      px[offset] = Math.round(r);
      px[offset + 1] = Math.round(g);
      px[offset + 2] = Math.round(b);
      px[offset + 3] = Math.round(bg * 255);
    }
  }

  return encodePng(S, S, px);
}

const targets = [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
  ['favicon-32.png', 32],
];

for (const [name, size] of targets) {
  fs.writeFileSync(path.join(OUT, name), render(size));
  console.log('wrote', name, size);
}
