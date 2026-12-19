#!/usr/bin/env node
/**
 * Generates the FITSMEN app icon, Android adaptive icon layers, themed (monochrome) icon and splash image.
 * No dependencies: shapes are drawn with signed-distance functions and written with a tiny PNG encoder.
 *   node tools/make-icons.js
 * Output: assets/icon.png, assets/adaptive-foreground.png, assets/adaptive-background.png,
 *         assets/adaptive-monochrome.png, assets/splash-icon.png
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'assets');
const S = 1024;

/* ---------- PNG encoder ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/* ---------- shapes ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
function roundRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r, qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
/** The mark: a forward-leaning F built from three bars. Units are relative to a 1000-unit letter box centred on (0,0). */
function markDist(x, y) {
  const sx = x + 0.2 * y;                       // lean forward
  const stem = roundRect(sx, y, -160, 0, 70, 280, 30);
  const top = roundRect(sx, y, 25, -220, 255, 60, 30);
  const mid = roundRect(sx, y, -10, 10, 220, 56, 30);
  return Math.min(stem, top, mid);
}

/* ---------- layers ---------- */
const VIOLET = [109, 64, 230], BRIGHT = [185, 162, 255], WHITE = [245, 244, 248];

function draw(file, { glow, mark, scale = 1, monochrome = false, transparent = false, ink = false }) {
  const buf = Buffer.alloc(S * S * 4);
  const px = 1000 / (S * 0.55 * scale);           // letter-box units per pixel
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    let r = 0, g = 0, b = 0, a = transparent ? 0 : 1;
    if (glow) {
      const dx = (i - S * 0.5) / S, dy = (j - S * 0.56) / S;
      const d = Math.hypot(dx * 1.05, dy);
      const k = 0.62 * Math.exp(-Math.pow(d / 0.30, 2)) + 0.18 * Math.exp(-Math.pow(d / 0.55, 2));
      r = VIOLET[0] * k; g = VIOLET[1] * k; b = VIOLET[2] * k;
    }
    if (mark) {
      const x = (i - S / 2) * px, y = (j - S / 2) * px;
      const d = markDist(x, y);
      const cov = 1 - smooth(-px, px, d);          // anti-aliased coverage
      if (cov > 0) {
        const t = clamp((y + 280) / 560, 0, 1);    // top white, bottom a touch of lilac
        const mr = ink ? 11 : monochrome ? 255 : WHITE[0] + (BRIGHT[0] - WHITE[0]) * t * 0.6;
        const mg = ink ? 11 : monochrome ? 255 : WHITE[1] + (BRIGHT[1] - WHITE[1]) * t * 0.6;
        const mb = ink ? 15 : monochrome ? 255 : WHITE[2] + (BRIGHT[2] - WHITE[2]) * t * 0.6;
        if (transparent && !glow) { r = mr; g = mg; b = mb; a = cov; }
        else { r = r + (mr - r) * cov; g = g + (mg - g) * cov; b = b + (mb - b) * cov; }
      }
    }
    const o = (j * S + i) * 4;
    buf[o] = clamp(Math.round(r), 0, 255); buf[o + 1] = clamp(Math.round(g), 0, 255); buf[o + 2] = clamp(Math.round(b), 0, 255); buf[o + 3] = Math.round(a * 255);
  }
  fs.writeFileSync(path.join(OUT, file), png(buf, S, S));
  console.log('wrote assets/' + file);
}

fs.mkdirSync(OUT, { recursive: true });
draw('icon.png', { glow: true, mark: true, scale: 1.35 });                                   // full-bleed legacy icon
draw('adaptive-background.png', { glow: true, mark: false });                             // glow only
draw('adaptive-foreground.png', { glow: false, mark: true, scale: 1.25, transparent: true }); // fits inside the 66% safe zone
draw('adaptive-monochrome.png', { glow: false, mark: true, scale: 1.25, transparent: true, monochrome: true });
draw('splash-icon.png', { glow: false, mark: true, scale: 1.1, transparent: true, ink: true });   // black mark on the light canvas
