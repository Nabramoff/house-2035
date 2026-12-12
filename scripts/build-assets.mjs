// Turns Blender output and Poly Haven downloads into web assets.
//   assets-src/house-raw.glb          -> public/models/house.glb (meshopt, quantized positions/normals)
//   assets-src/lightmaps/*.png        -> public/lightmaps/*.webp, src/generated/lightmaps.json
//   assets-src/polyhaven/textures/... -> public/textures/<id>_{diff,nor,rough}.webp
// Usage: node scripts/build-assets.mjs [--only glb,lightmaps,textures]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { cloneDocument, dedup, prune, quantize, meshopt, weld, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'assets-src');
const PUB = path.join(ROOT, 'public');
const GEN = path.join(ROOT, 'src', 'generated');
const only = (() => {
  const i = process.argv.indexOf('--only');
  return i > 0 ? new Set(process.argv[i + 1].split(',')) : null;
})();
const want = (k) => !only || only.has(k);
const mkdir = (p) => fs.mkdirSync(p, { recursive: true });
const kb = (n) => (n / 1024).toFixed(0) + ' KB';

// The house ships as two files: the part you see on arrival (great room, entry, exterior,
// roof, glass) and the bedroom wing plus service rooms, which load after the visitor enters.
const LATER = /_(wing|service)$/;

async function buildGlb(name) {
  const src = path.join(SRC, name + '-raw.glb');
  if (!fs.existsSync(src)) return console.log('skip', name, '(no raw glb)');
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'meshopt.encoder': MeshoptEncoder,
    'meshopt.decoder': MeshoptDecoder,
  });
  const raw = await io.read(src);
  const parts = [
    [name, (n) => !LATER.test(n)],
    [name + '-b', (n) => LATER.test(n)],
  ];
  mkdir(path.join(PUB, 'models'));
  for (const [file, keep] of parts) {
    const doc = cloneDocument(raw);
    // keep only the default scene (Blender can export helper scenes)
    const main = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0];
    for (const sc of doc.getRoot().listScenes()) if (sc !== main) sc.dispose();
    doc.getRoot().setDefaultScene(main);
    for (const node of doc.getRoot().listNodes()) {
      // top-level group nodes carry the group name; drop the ones that belong in the other file
      const top = !node.getParentNode();
      if (top && !keep(node.getName())) node.dispose();
    }
    await doc.transform(
      prune({ keepAttributes: true, keepExtras: true }),
      dedup(),
      weld(),
      // Texture coordinates stay float: UV0 is in metres and the lightmap UV needs full precision.
      quantize({ pattern: /^(POSITION|NORMAL)$/, quantizePosition: 16, quantizeNormal: 10 }),
      prune({ keepAttributes: true, keepExtras: true }),
      // Poly Haven model textures: 512 px is plenty at room scale.
      textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 82 }),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
    );
    const out = path.join(PUB, 'models', file + '.glb');
    await io.write(out, doc);
    const names = doc.getRoot().getDefaultScene().listChildren().map((n) => n.getName());
    console.log('glb', file, kb(fs.statSync(out).size), names.join(' '));
  }
  console.log('glb source', kb(fs.statSync(src).size));
}

async function buildLightmaps() {
  const dir = path.join(SRC, 'lightmaps');
  if (!fs.existsSync(dir)) return console.log('skip lightmaps');
  mkdir(path.join(PUB, 'lightmaps'));
  mkdir(GEN);
  let total = 0;
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.png'))) {
    const out = path.join(PUB, 'lightmaps', f.replace('.png', '.webp'));
    await sharp(path.join(dir, f)).webp({ quality: 92, smartSubsample: true, effort: 5 }).toFile(out);
    total += fs.statSync(out).size;
  }
  fs.copyFileSync(path.join(dir, 'lightmaps.json'), path.join(GEN, 'lightmaps.json'));
  console.log('lightmaps', kb(total));
}

function findMap(dir, key) {
  if (!fs.existsSync(dir)) return null;
  const f = fs.readdirSync(dir).find((f) => f.includes('_' + key + '_'));
  return f ? path.join(dir, f) : null;
}

async function buildTextures() {
  const table = JSON.parse(fs.readFileSync(path.join(ROOT, 'plan', 'materials.json'), 'utf8')).materials;
  const outDir = path.join(PUB, 'textures');
  mkdir(outDir);
  const done = new Map();
  let total = 0;
  for (const [name, m] of Object.entries(table)) {
    if (!m.tex) continue;
    const id = m.tex;
    const res = m.texRes || 1024;
    const prev = done.get(id) || { res: 0, diff: false };
    const dir = path.join(SRC, 'polyhaven', 'textures', id);
    const jobs = [];
    if (m.map !== false && (!prev.diff || prev.res < res)) jobs.push(['diff', 'diff', 86]);
    if (prev.res < res) jobs.push(['nor_gl', 'nor', 90], ['rough', 'rough', 84]);
    for (const [key, suffix, q] of jobs) {
      const src = findMap(dir, key);
      if (!src) {
        console.warn('missing', id, key);
        continue;
      }
      const out = path.join(outDir, `${id}_${suffix}.webp`);
      let img = sharp(src).resize(res, res, { fit: 'fill' });
      if (suffix === 'rough') img = img.greyscale();
      await img.webp({ quality: q, effort: 5 }).toFile(out);
      total += fs.statSync(out).size;
    }
    done.set(id, { res: Math.max(prev.res, res), diff: prev.diff || m.map !== false });
  }
  console.log('textures', done.size, 'sets', kb(total));
}

if (want('glb')) await buildGlb('house');
if (want('lightmaps')) await buildLightmaps();
if (want('textures')) await buildTextures();
