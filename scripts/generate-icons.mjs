import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const outDir = path.resolve("public");
fs.mkdirSync(outDir, { recursive: true });

const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([lenBuf, combined, crcBuf]);
}

function sdSegment(px, py, ax, ay, bx, by, halfWidth) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h) - halfWidth;
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;
const blend = (base, top, alpha) => [
  Math.round(lerp(base[0], top[0], alpha)),
  Math.round(lerp(base[1], top[1], alpha)),
  Math.round(lerp(base[2], top[2], alpha)),
];

function renderIconPng(size) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  const aa = 1.5 / size;

  for (let y = 0; y < size; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    const ny = (y + 0.5) / size - 0.5;

    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size - 0.5;
      const gradT = clamp01((nx + ny + 1) * 0.5);

      let rgb = [
        Math.round(lerp(15, 30, gradT)),
        Math.round(lerp(23, 41, gradT)),
        Math.round(lerp(42, 59, gradT)),
      ];

      const dCircle = Math.hypot(nx, ny) - 0.32;
      const circleAlpha = clamp01(0.5 - dCircle / aa);
      if (circleAlpha > 0) {
        const badgeT = clamp01((nx + ny + 0.64) / 1.28);
        const blue = [
          Math.round(lerp(59, 29, badgeT)),
          Math.round(lerp(130, 78, badgeT)),
          Math.round(lerp(246, 216, badgeT)),
        ];
        rgb = blend(rgb, blue, circleAlpha);

        const dLeftRing = Math.abs(Math.hypot(nx + 0.105, ny - 0.115) - 0.058) - 0.016;
        const dRightRing = Math.abs(Math.hypot(nx - 0.105, ny - 0.115) - 0.058) - 0.016;
        const dLeftBlade = sdSegment(nx, ny, -0.072, 0.07, 0.137, -0.177, 0.018);
        const dRightBlade = sdSegment(nx, ny, 0.072, 0.07, -0.137, -0.177, 0.018);
        const dScissors = Math.min(dLeftRing, dRightRing, dLeftBlade, dRightBlade);
        const dPivotHole = Math.hypot(nx, ny + 0.015) - 0.019;

        const iconAlpha = clamp01(0.5 - dScissors / aa) * (1 - clamp01(0.5 - dPivotHole / aa));
        if (iconAlpha > 0) {
          rgb = blend(rgb, [255, 255, 255], iconAlpha);
        }
      }

      const off = rowStart + 1 + x * 4;
      raw[off] = rgb[0];
      raw[off + 1] = rgb[1];
      raw[off + 2] = rgb[2];
      raw[off + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", zlib.deflateSync(raw)),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const t of [
  { name: "apple-touch-icon.png", size: 180 },
  { name: "pwa-192x192.png", size: 192 },
  { name: "pwa-512x512.png", size: 512 },
]) {
  const outPath = path.join(outDir, t.name);
  fs.writeFileSync(outPath, renderIconPng(t.size));
  console.log(`Generated ${outPath} (${t.size}x${t.size})`);
}
