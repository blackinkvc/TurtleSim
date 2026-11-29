// 生成 Tauri 所需的占位图标（PNG + ICO），零第三方依赖。
// 用法：node tools/make_icons.mjs
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT_DIR = join(import.meta.dirname, '..', 'apps', 'desktop', 'src-tauri', 'icons');

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) {
    c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0; // filter: none
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const COLORS = {
  bg: [244, 239, 230, 255],
  shell: [79, 107, 69, 255],
  shellLine: [62, 85, 54, 255],
  skin: [126, 154, 100, 255],
  eye: [38, 34, 29, 255],
};

function renderRaw(size, SS = 4) {
  const S = size * SS;
  const scale = S / 128;
  const pixels = new Uint8ClampedArray(S * S * 4);

  const paint = (x, y, color) => {
    if (x < 0 || y < 0 || x >= S || y >= S) return;
    const i = (y * S + x) * 4;
    pixels[i] = color[0];
    pixels[i + 1] = color[1];
    pixels[i + 2] = color[2];
    pixels[i + 3] = color[3];
  };

  const insideRounded = (x, y) => {
    const nx = (x + 0.5) / scale;
    const ny = (y + 0.5) / scale;
    const r = 26;
    const x0 = 6;
    const x1 = 122;
    const y0 = 6;
    const y1 = 122;
    if (nx < x0 || nx > x1 || ny < y0 || ny > y1) return false;
    const cx = Math.min(Math.max(nx, x0 + r), x1 - r);
    const cy = Math.min(Math.max(ny, y0 + r), y1 - r);
    return (nx - cx) ** 2 + (ny - cy) ** 2 <= r * r;
  };

  const ellipses = [
    // 四肢
    { cx: 40, cy: 98, rx: 9, ry: 7, color: COLORS.skin },
    { cx: 88, cy: 98, rx: 9, ry: 7, color: COLORS.skin },
    { cx: 40, cy: 52, rx: 8, ry: 6, color: COLORS.skin },
    { cx: 88, cy: 52, rx: 8, ry: 6, color: COLORS.skin },
    // 头
    { cx: 101, cy: 48, rx: 13, ry: 11, color: COLORS.skin },
    // 壳
    { cx: 62, cy: 74, rx: 41, ry: 29, color: COLORS.shell },
  ];

  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      if (insideRounded(x, y)) paint(x, y, COLORS.bg);
    }
  }

  for (const shape of ellipses) {
    for (let y = 0; y < S; y += 1) {
      for (let x = 0; x < S; x += 1) {
        const nx = (x + 0.5) / scale;
        const ny = (y + 0.5) / scale;
        const dx = (nx - shape.cx) / shape.rx;
        const dy = (ny - shape.cy) / shape.ry;
        if (dx * dx + dy * dy <= 1) paint(x, y, shape.color);
      }
    }
  }

  // 甲片分隔线
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const nx = (x + 0.5) / scale;
      const ny = (y + 0.5) / scale;
      const dx = (nx - 62) / 41;
      const dy = (ny - 74) / 29;
      if (dx * dx + dy * dy > 1) continue;
      const band = Math.round((ny - 45) / 9);
      if (Math.abs((ny - 45) - band * 9) < 0.9 && dx * dx + dy * dy < 0.92) {
        paint(x, y, COLORS.shellLine);
      }
    }
  }

  // 眼睛
  const eyeRadius = 2.2 * scale;
  const eyeX = 108 * scale;
  const eyeY = 46 * scale;
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      if ((x - eyeX) ** 2 + (y - eyeY) ** 2 <= eyeRadius ** 2) paint(x, y, COLORS.eye);
    }
  }

  // 下采样
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const i = ((y * SS + sy) * S + (x * SS + sx)) * 4;
          r += pixels[i];
          g += pixels[i + 1];
          b += pixels[i + 2];
          a += pixels[i + 3];
        }
      }
      const count = SS * SS;
      const o = (y * size + x) * 4;
      out[o] = Math.round(r / count);
      out[o + 1] = Math.round(g / count);
      out[o + 2] = Math.round(b / count);
      out[o + 3] = Math.round(a / count);
    }
  }
  return out;
}

function encodeIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);

  let offset = 6 + entries.length * 16;
  const directory = [];
  for (const entry of entries) {
    const head = Buffer.alloc(16);
    head[0] = entry.size >= 256 ? 0 : entry.size;
    head[1] = entry.size >= 256 ? 0 : entry.size;
    head[2] = 0;
    head[3] = 0;
    head.writeUInt16LE(1, 4);
    head.writeUInt16LE(32, 6);
    head.writeUInt32LE(entry.data.length, 8);
    head.writeUInt32LE(offset, 12);
    directory.push(head);
    offset += entry.data.length;
  }

  return Buffer.concat([header, ...directory, ...entries.map((entry) => entry.data)]);
}

mkdirSync(OUT_DIR, { recursive: true });

const sizes = [16, 32, 48, 128, 256];
const pngs = new Map();
for (const size of sizes) {
  pngs.set(size, encodePng(size, renderRaw(size)));
}

writeFileSync(join(OUT_DIR, '32x32.png'), pngs.get(32));
writeFileSync(join(OUT_DIR, '128x128.png'), pngs.get(128));
writeFileSync(join(OUT_DIR, '256x256.png'), pngs.get(256));
// 安卓 / tauri icon 的源图
writeFileSync(join(OUT_DIR, 'icon.png'), encodePng(1024, renderRaw(1024, 2)));
writeFileSync(
  join(OUT_DIR, 'icon.ico'),
  encodeIco(sizes.filter((size) => size <= 256).map((size) => ({ size, data: pngs.get(size) }))),
);

console.log(`icons written to ${OUT_DIR}`);
