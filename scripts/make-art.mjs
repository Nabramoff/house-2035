// Generates the framed prints that hang in the house (original compositions, SVG -> WebP).
// Also prints each image's average colour for plan/materials.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public', 'art');
fs.mkdirSync(OUT, { recursive: true });

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const W = 600;
const H = 800;
const paper = '#efe9df';
const grain = `<filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.4  0 0 0 0 0.35  0 0 0 0.09 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>`;
const wrap = (body, bg = paper, w = W, h = H) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${grain}</defs><rect width="100%" height="100%" fill="${bg}"/>${body}<rect width="100%" height="100%" filter="url(#g)"/></svg>`;

const arts = {
  // terracotta arch on sand
  art_1: wrap(`<path d="M150 690 V380 a150 150 0 0 1 300 0 V690 Z" fill="#b8643f"/><circle cx="300" cy="250" r="46" fill="#e2b36b"/><rect x="110" y="690" width="380" height="14" fill="#3a3430"/>`),
  // layered hills
  art_2: wrap(
    `<rect width="600" height="800" fill="#dfe3df"/><circle cx="420" cy="230" r="70" fill="#f0d6a6"/>` +
      [0, 1, 2, 3]
        .map((i) => {
          const y = 430 + i * 90;
          const c = ['#a9b7ad', '#8a9c8f', '#6b8172', '#4f6456'][i];
          let d = `M0 ${y}`;
          for (let x = 0; x <= 600; x += 60) d += ` Q ${x + 30} ${y - 40 - rnd() * 60} ${x + 60} ${y - rnd() * 20}`;
          return `<path d="${d} V800 H0 Z" fill="${c}"/>`;
        })
        .join(''),
    '#dfe3df',
  ),
  // op-art squares, orange and white
  art_3: wrap(
    Array.from({ length: 9 }, (_, i) => {
      const s = 560 - i * 60;
      return `<rect x="${300 - s / 2}" y="${400 - s / 2}" width="${s}" height="${s}" fill="${i % 2 ? '#f3ece2' : '#c2652f'}"/>`;
    }).join(''),
    '#f3ece2',
  ),
  // color field
  art_4: wrap(`<rect x="70" y="80" width="460" height="330" fill="#2f3d52"/><rect x="70" y="440" width="460" height="280" fill="#d9a89a"/>`, '#e8e1d6'),
  // brush line
  art_5: wrap(
    `<path d="M120 560 C 200 240, 360 700, 470 260" stroke="#2b2724" stroke-width="18" fill="none" stroke-linecap="round"/><circle cx="430" cy="600" r="34" fill="#c45d3c"/>`,
  ),
  // leaves
  art_6: wrap(
    Array.from({ length: 7 }, (_, i) => {
      const a = -60 + i * 20;
      return `<g transform="translate(300 700) rotate(${a})"><path d="M0 0 C 40 -150, 40 -300, 0 -420 C -40 -300, -40 -150, 0 0 Z" fill="${i % 2 ? '#6d7a4e' : '#8a9466'}"/></g>`;
    }).join(''),
    '#ece6da',
  ),
  // wide horizon, for over the sofa or bed (landscape format)
  art_7: wrap(
    `<rect width="1200" height="800" fill="#d9dcd6"/><rect y="470" width="1200" height="330" fill="#9a9b86"/><rect y="455" width="1200" height="30" fill="#b9b49a"/><circle cx="840" cy="300" r="60" fill="#eadbb8"/>`,
    '#d9dcd6',
    1200,
    800,
  ),
  // stacked stones
  art_8: wrap(
    `<ellipse cx="300" cy="640" rx="170" ry="70" fill="#5d5a52"/><ellipse cx="300" cy="520" rx="125" ry="58" fill="#a39b8c"/><ellipse cx="300" cy="418" rx="88" ry="46" fill="#c9b79b"/><ellipse cx="300" cy="338" rx="55" ry="34" fill="#3f4a4f"/>`,
  ),
};

for (const [name, svg] of Object.entries(arts)) {
  const buf = Buffer.from(svg);
  const out = path.join(OUT, `${name}.webp`);
  await sharp(buf).webp({ quality: 86 }).toFile(out);
  const { channels } = await sharp(buf).stats();
  const hex = channels
    .slice(0, 3)
    .map((c) => Math.round(c.mean).toString(16).padStart(2, '0'))
    .join('');
  console.log(name, '#' + hex);
}
