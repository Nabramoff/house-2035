// Rebuilds the static house in Blender (headless), then turns its output into web assets.
//   npm run assets:blender -- --bake 64 --res 0.5
// Options after -- go to blender/build_house.py (see the top of that file).
// BLENDER=/path/to/blender overrides the default macOS location.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BLENDER = process.env.BLENDER || '/Applications/Blender.app/Contents/MacOS/Blender';
// --python-exit-code: a Python error must stop the pipeline, not hand stale files to the asset step
const args = ['-b', '--factory-startup', '--python-exit-code', '1', '--python', path.join(ROOT, 'blender', 'build_house.py'), '--', ...process.argv.slice(2)];

const b = spawnSync(BLENDER, args, { cwd: ROOT, stdio: 'inherit' });
if (b.status !== 0) process.exit(b.status ?? 1);
const a = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-assets.mjs'), '--only', 'glb,lightmaps'], { cwd: ROOT, stdio: 'inherit' });
process.exit(a.status ?? 0);
