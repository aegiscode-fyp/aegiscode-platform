// Renders every raster brand asset from the one mark in src/app/icon.svg.
// Run after changing the mark:  node scripts/brand-assets.mjs
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const root = new URL("..", import.meta.url);
const out = (p) => new URL(p, root);
const svg = await readFile(out("src/app/icon.svg"), "utf8");

/** The mark with a different corner radius and content scale (for full-bleed/maskable icons). */
function variant({ radius = 8, scale = 1 }) {
  const offset = (32 - 32 * scale) / 2;
  return svg
    .replace('rx="8"', `rx="${radius}"`)
    .replace(/<rect x="\.5"[^>]*\/>/, radius ? '$&' : "")
    .replace(/(<path [\s\S]*<\/svg>)/, `<g transform="translate(${offset} ${offset}) scale(${scale})">$1`)
    .replace("</svg>", "</g></svg>");
}

const png = (source, size) => sharp(Buffer.from(source), { density: 72 * (size / 32) * 2 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer();

// favicon.ico: 16, 32 and 48 px PNGs in one ICO container.
async function ico(sizes) {
  const images = await Promise.all(sizes.map((s) => png(svg, s)));
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach((img, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(sizes[i] % 256, e);
    header.writeUInt8(sizes[i] % 256, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(img.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += img.length;
  });
  return Buffer.concat([header, ...images]);
}

const jobs = {
  "src/app/favicon.ico": () => ico([16, 32, 48]),
  // iOS rounds the corners itself, so this one is full-bleed.
  "src/app/apple-icon.png": () => png(variant({ radius: 0, scale: 0.86 }), 180),
  "public/icons/icon-192.png": () => png(svg, 192),
  "public/icons/icon-512.png": () => png(svg, 512),
  // Android masks to a circle or squircle: keep the shield inside the 80% safe zone.
  "public/icons/icon-maskable-512.png": () => png(variant({ radius: 0, scale: 0.72 }), 512),
  // Emails cannot use SVG (Gmail strips it).
  "public/brand/email-logo.png": () => png(svg, 96),
};

for (const [path, make] of Object.entries(jobs)) {
  await writeFile(out(path), await make());
  console.log("wrote", path);
}
