// Draws every icon of the game: `npm run icons`. Only needed when a drawing changes.
//   public/logo.svg             the logo, for everything from 48 pixels up
//   desktop/icon/small-*.svg    drawn for 16, 24 and 32 pixels, where the logo would turn to mush
// Makes the icons of the website in public/ and those of the desktop app and its installer in desktop/build/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
// Comes with @vite-pwa/assets-generator.
import sharp from 'sharp';

const ROOT = join(import.meta.dirname, '..');
const SITE = join(ROOT, 'public');
const APP = join(ROOT, 'desktop', 'build');
const IRON = '#161a19';

const logo = { file: join(SITE, 'logo.svg'), drawnFor: 504 };
const small = (size) => ({ file: join(ROOT, 'desktop', 'icon', `small-${size}.svg`), drawnFor: size });
/** The drawing that suits a size best. */
const drawingFor = (size) => (size < 20 ? small(16) : size < 32 ? small(24) : size < 48 ? small(32) : logo);

/** The icon with a transparent background. */
const icon = (size, { file, drawnFor } = drawingFor(size)) =>
  sharp(readFileSync(file), { density: 72 * Math.max(1, size / drawnFor) }).resize(size, size);

/** The icon on iron, for systems that cut their own shape out of it. */
async function onIron(size, share) {
  const inner = Math.round(size * share);
  const at = Math.round((size - inner) / 2);
  return sharp({ create: { width: size, height: size, channels: 4, background: IRON } })
    .composite([{ input: await icon(inner).png().toBuffer(), left: at, top: at }]);
}

/** Rows of a Windows bitmap: from the bottom up, blue first, each filled up to 4 bytes. */
function bitmapRows(data, width, height, channels) {
  const stride = Math.ceil((width * channels) / 4) * 4;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = ((height - 1 - y) * width + x) * channels;
      const to = y * stride + x * channels;
      rows[to] = data[from + 2];
      rows[to + 1] = data[from + 1];
      rows[to + 2] = data[from];
      if (channels === 4) rows[to + 3] = data[from + 3];
    }
  }
  return rows;
}

function bitmapHeader(width, height, channels, bytes) {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(width, 4);
  header.writeInt32LE(height, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(channels * 8, 14);
  header.writeUInt32LE(bytes, 20);
  return header;
}

/** Bitmaps below 256 pixels, as old parts of Windows and the installer expect, and PNG for 256. */
async function icoOf(sizes) {
  const images = await Promise.all(sizes.map(async (size) => {
    if (size >= 256) return icon(size).png({ compressionLevel: 9 }).toBuffer();
    const pixels = bitmapRows(await icon(size).ensureAlpha().raw().toBuffer(), size, size, 4);
    // After the picture comes a mask of one bit per pixel. It stays empty, because the picture has its own transparency.
    const mask = Buffer.alloc(Math.ceil(size / 32) * 4 * size);
    return Buffer.concat([bitmapHeader(size, size * 2, 4, pixels.length + mask.length), pixels, mask]);
  }));
  const list = Buffer.alloc(6 + 16 * images.length);
  list.writeUInt16LE(1, 2);
  list.writeUInt16LE(images.length, 4);
  let at = list.length;
  images.forEach((image, i) => {
    const entry = 6 + 16 * i;
    list[entry] = sizes[i] % 256;
    list[entry + 1] = sizes[i] % 256;
    list.writeUInt16LE(1, entry + 4);
    list.writeUInt16LE(32, entry + 6);
    list.writeUInt32LE(image.length, entry + 8);
    list.writeUInt32LE(at, entry + 12);
    at += image.length;
  });
  return Buffer.concat([list, ...images]);
}

/** A picture for the installer, which only takes plain Windows bitmaps. */
async function bmpOf(svg, width, height) {
  const data = await sharp(Buffer.from(svg), { density: 72 }).resize(width, height).flatten({ background: IRON }).removeAlpha().raw().toBuffer();
  const rows = bitmapRows(data, width, height, 3);
  const file = Buffer.alloc(14);
  file.write('BM');
  file.writeUInt32LE(54 + rows.length, 2);
  file.writeUInt32LE(54, 10);
  return Buffer.concat([file, bitmapHeader(width, height, 3, rows.length), rows]);
}

const picture = async (size) => `data:image/png;base64,${(await icon(size, logo).png().toBuffer()).toString('base64')}`;

/** Beside the first and last page of the installer: the logo over the lines of a map. */
async function sidebar(width, height) {
  const lines = Array.from({ length: 13 }, (_, i) => {
    const y = 20 + i * 26;
    return `<path d="M-10 ${y}C30 ${y - 34} 52 ${y + 26} 86 ${y - 4}S136 ${y - 44} 176 ${y - 12}"/>`;
  }).join('');
  return bmpOf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">
    <defs><radialGradient id="lamp" cx=".4" cy=".3" r=".9"><stop offset="0" stop-color="#48534f"/><stop offset=".45" stop-color="#252c2a"/><stop offset="1" stop-color="#0d100f"/></radialGradient></defs>
    <rect width="${width}" height="${height}" fill="url(#lamp)"/>
    <g fill="none" stroke="#b9c4b4" stroke-opacity=".14" stroke-width="1.2">${lines}</g>
    <path fill="none" stroke="#d9482c" stroke-width="3" d="M112 0C124 30 98 52 104 84M102 188C92 220 118 240 108 270S124 300 118 ${height}"/>
    <image href="${await picture(116)}" x="24" y="78" width="116" height="116"/>
    <path fill="#c9a45c" d="M${width - 3} 0h3v${height}h-3Z"/><path fill="#0b0e0d" d="M${width - 4} 0h1v${height}h-1Z"/>
  </svg>`, width, height);
}

/** The strip at the top of the pages between. The installer writes black text on the left, so it stays light. */
async function header(width, height) {
  return bmpOf(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" fill="#fff"/>
    <image href="${await picture(48)}" x="${width - 54}" y="4" width="48" height="48"/>
  </svg>`, width, height);
}

mkdirSync(APP, { recursive: true });
const png = (image) => image.png({ compressionLevel: 9 }).toBuffer();
const files = {
  [join(SITE, 'favicon.svg')]: readFileSync(small(32).file),
  [join(SITE, 'favicon.ico')]: await icoOf([16, 24, 32, 48]),
  [join(SITE, 'pwa-64x64.png')]: await png(icon(64)),
  [join(SITE, 'pwa-192x192.png')]: await png(icon(192)),
  [join(SITE, 'pwa-512x512.png')]: await png(icon(512)),
  // A phone may cut a circle of 80% out of this one.
  [join(SITE, 'maskable-icon-512x512.png')]: await png(await onIron(512, 0.7)),
  [join(SITE, 'apple-touch-icon-180x180.png')]: await png(await onIron(180, 0.84)),
  [join(APP, 'icon.ico')]: await icoOf([16, 20, 24, 32, 40, 48, 64, 128, 256]),
  [join(APP, 'icon.png')]: await png(icon(1024)),
  [join(APP, 'icon-512.png')]: await png(icon(512)),
  [join(APP, 'installerSidebar.bmp')]: await sidebar(164, 314),
  [join(APP, 'installerHeader.bmp')]: await header(150, 57),
};
for (const [file, content] of Object.entries(files)) {
  writeFileSync(file, content);
  console.log(`${String(content.length).padStart(8)}  ${file.slice(ROOT.length + 1)}`);
}
