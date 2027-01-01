// 生成 PWA / APK 图标 PNG（纯 Node，无依赖）：node make_icons.mjs
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(DIR, 'console_app');

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, c]);
}
function writePng(file, w, h, pixel) {
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = pixel(x + 0.5, y + 0.5);
      const o = y * stride + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(file, png);
  console.log('icon ->', file, png.length, 'bytes');
}

// 几何（512 设计坐标系）
function roundRectSdf(px, py, x, y, w, h, r) {
  const cx = x + w / 2, cy = y + h / 2;
  const qx = Math.abs(px - cx) - (w / 2 - r), qy = Math.abs(py - cy) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
// 三角形 (ax,ay) (bx,by) (cx,cy) 内点判定（重心）
function inTri(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

function sample(x, y) {
  // 512 设计空间：粉色圆角方底 + 白色团子脸（小梦宝）+ 腮红
  if (roundRectSdf(x, y, 0, 0, 512, 512, 112) > 0) return [0, 0, 0, 0];
  const t = Math.max(0, Math.min(1, (x + y) / 1024));
  let r = 255, g = Math.round(247 - 34 * t), b = Math.round(250 - 28 * t);
  // 耳朵（两个小圆）
  const ear = Math.min(Math.hypot(x - 162, y - 150), Math.hypot(x - 350, y - 150));
  if (ear <= 56) { r = 255; g = 255; b = 255; if (ear >= 44) { r = 255; g = 157; b = 185; } }
  // 团子脸
  const d = Math.hypot(x - 256, y - 288);
  if (d <= 168) {
    r = 255; g = 255; b = 255;
    if (d >= 154) { r = 255; g = 157; b = 185; }
  }
  // 眼睛 + 高光
  if (Math.hypot(x - 196, y - 274) <= 24 || Math.hypot(x - 316, y - 274) <= 24) { r = 90; g = 65; b = 80; }
  if (Math.hypot(x - 188, y - 265) <= 8 || Math.hypot(x - 308, y - 265) <= 8) { r = 255; g = 255; b = 255; }
  // 腮红
  const bl = Math.hypot((x - 148) / 38, (y - 332) / 22), br = Math.hypot((x - 364) / 38, (y - 332) / 22);
  if (bl <= 1 || br <= 1) { r = 255; g = 176; b = 198; }
  // 嘴（两个小圆拼 ω）
  if (Math.hypot(x - 242, y - 338) <= 11 || Math.hypot(x - 270, y - 338) <= 11) { r = 90; g = 65; b = 80; }
  return [r, g, b, 255];
}

function makePng(size) {
  const s = size / 512;
  const SS = 2; // 2x2 超采样抗锯齿
  return (x, y) => {
    let R = 0, G = 0, B = 0, A = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const c = sample((x + (sx + 0.5) / SS - 0.5) / s, (y + (sy + 0.5) / SS - 0.5) / s);
      R += c[0] * c[3]; G += c[1] * c[3]; B += c[2] * c[3]; A += c[3];
    }
    if (A === 0) return [0, 0, 0, 0];
    const n = SS * SS;
    return [Math.round(R / A), Math.round(G / A), Math.round(B / A), Math.round(A / n)];
  };
}

writePng(path.join(OUT, 'icon-192.png'), 192, 192, makePng(192));
writePng(path.join(OUT, 'icon-512.png'), 512, 512, makePng(512));

// Android 启动图标（各密度 mipmap）
const AND_RES = path.join(DIR, 'android', 'res');
const APK_ICONS = { 'mipmap-mdpi': 48, 'mipmap-hdpi': 72, 'mipmap-xhdpi': 96, 'mipmap-xxhdpi': 144, 'mipmap-xxxhdpi': 192 };
for (const [d, sz] of Object.entries(APK_ICONS)) {
  const dir = path.join(AND_RES, d);
  fs.mkdirSync(dir, { recursive: true });
  writePng(path.join(dir, 'ic_launcher.png'), sz, sz, makePng(sz));
}
