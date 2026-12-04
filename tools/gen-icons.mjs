// Generates the extension icons (original artwork: teal->blue rounded square with a "V"). No dependencies.
// Usage: node tools/gen-icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function distToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby)));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function render(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const SS = 3; // supersampling
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x += 1) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const u = (x + (sx + 0.5) / SS) / size;
          const v = (y + (sy + 0.5) / SS) / size;
          // rounded-square mask
          const rad = 0.22;
          const dx = Math.max(Math.abs(u - 0.5) - (0.5 - rad), 0);
          const dy = Math.max(Math.abs(v - 0.5) - (0.5 - rad), 0);
          if (Math.hypot(dx, dy) > rad) continue;
          const k = (u + v) / 2;
          let cr = 45 + (56 - 45) * k, cg = 212 + (189 - 212) * k, cb = 191 + (248 - 191) * k; // #2dd4bf -> #38bdf8
          const d = Math.min(distToSegment(u, v, 0.24, 0.26, 0.5, 0.76), distToSegment(u, v, 0.76, 0.26, 0.5, 0.76));
          if (d < 0.075) [cr, cg, cb] = [4, 32, 28];
          r += cr; g += cg; b += cb; a += 255;
        }
      }
      const n = SS * SS;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const cover = a / (255 * n);
      raw[o] = cover ? Math.round(r / (cover * n)) : 0;
      raw[o + 1] = cover ? Math.round(g / (cover * n)) : 0;
      raw[o + 2] = cover ? Math.round(b / (cover * n)) : 0;
      raw[o + 3] = Math.round(a / n);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(join(root, 'icons'), { recursive: true });
for (const size of [16, 32, 48, 128]) {
  writeFileSync(join(root, 'icons', `icon${size}.png`), render(size));
  console.log(`wrote icons/icon${size}.png`);
}
