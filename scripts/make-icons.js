// Generates src/assets/icon.png, tray-on.png, tray-off.png (a mic glyph in a circle).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      // 4x supersampling for smooth edges
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const p = pixel((x + (sx + 0.5) / 4) / size, (y + (sy + 0.5) / 4) / size);
        r += p[0] * p[3]; g += p[1] * p[3]; b += p[2] * p[3]; a += p[3];
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = a ? r / a : 0; raw[o + 1] = a ? g / a : 0; raw[o + 2] = a ? b / a : 0; raw[o + 3] = a / 16;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

function capsule(x, y, cx, top, bot, r) {
  const cy = Math.max(top, Math.min(bot, y));
  return Math.hypot(x - cx, y - cy) <= r;
}
function micGlyph(x, y) {
  if (capsule(x, y, 0.5, 0.3, 0.48, 0.1)) return true; // head
  const d = Math.hypot(x - 0.5, y - 0.48);
  if (y > 0.48 && d > 0.17 && d < 0.215) return true; // cradle arc
  if (y > 0.48 && y < 0.5 && Math.abs(x - 0.5) > 0.17 && Math.abs(x - 0.5) < 0.215) return true;
  if (Math.abs(x - 0.5) < 0.022 && y > 0.68 && y < 0.77) return true; // stem
  if (Math.abs(x - 0.5) < 0.11 && y > 0.75 && y < 0.79) return true; // base
  return false;
}
function make(bg) {
  return (x, y) => {
    if (Math.hypot(x - 0.5, y - 0.5) > 0.5) return [0, 0, 0, 0];
    if (micGlyph(x, y)) return [255, 255, 255, 255];
    return [...bg, 255];
  };
}

const out = path.join(__dirname, '..', 'src', 'assets');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon.png'), png(256, make([88, 101, 242])));
fs.writeFileSync(path.join(out, 'tray-on.png'), png(32, make([35, 165, 90])));
fs.writeFileSync(path.join(out, 'tray-off.png'), png(32, make([128, 132, 142])));
console.log('icons written to', out);
