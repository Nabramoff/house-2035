// Downloads the CC0 Poly Haven assets listed in scripts/assets-manifest.json into assets-src/ (ignored by git).
// Each asset gets its own folder. Re-running skips files that already exist.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'scripts/assets-manifest.json'), 'utf8'));
const out = path.join(root, 'assets-src/polyhaven');
const UA = { 'User-Agent': 'house-asset-fetch/1.0' };

async function json(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
}
async function download(url, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}

const jobs = [];
for (const [id, res] of Object.entries(manifest.hdris)) {
  jobs.push(async () => {
    const f = await json(`https://api.polyhaven.com/files/${id}`);
    await download(f.hdri[res].hdr.url, path.join(out, 'hdris', id, `${id}_${res}.hdr`));
  });
}
for (const [id, res] of Object.entries(manifest.textures)) {
  jobs.push(async () => {
    const f = await json(`https://api.polyhaven.com/files/${id}`);
    const pick = { Diffuse: 'diff', nor_gl: 'nor_gl', Rough: 'rough' };
    for (const [key, short] of Object.entries(pick)) {
      const entry = f[key]?.[res]?.jpg ?? f[key]?.[res]?.png;
      if (!entry) { console.warn(`no ${key} for ${id}`); continue; }
      const ext = entry.url.split('.').pop();
      await download(entry.url, path.join(out, 'textures', id, `${id}_${short}_${res}.${ext}`));
    }
  });
}
for (const id of manifest.models) {
  jobs.push(async () => {
    const f = await json(`https://api.polyhaven.com/files/${id}`);
    const g = f.gltf['1k'].gltf;
    const dir = path.join(out, 'models', id);
    await download(g.url, path.join(dir, path.basename(new URL(g.url).pathname)));
    for (const [rel, inc] of Object.entries(g.include ?? {})) await download(inc.url, path.join(dir, rel));
  });
}

let done = 0;
const queue = [...jobs];
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const job = queue.shift();
    try { await job(); } catch (e) { console.error('FAILED', e.message); }
    done++;
  }
}));
console.log(`fetched ${done} assets into ${path.relative(root, out)}`);
