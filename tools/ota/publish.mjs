// Publishes an over-the-air update to GitHub Pages (https://<owner>.github.io/fitsmen/updates/android/<runtime>/).
// Phones running a build with the same runtimeVersion (app.json) download it by themselves and use it after a restart.
// JavaScript and assets only: anything in native code (the lock, notifications, the food list) needs a new APK.
// Usage (from the project folder): node tools/ota/publish.mjs "What changed"
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const message = process.argv[2] ?? 'Update';
const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8')).expo;
const runtime = app.runtimeVersion;
const base = app.updates.url.replace(/\/manifest\.json$/, '');
if (!runtime || !base.includes(`/${runtime}`)) throw new Error('app.json updates.url must end with /<runtimeVersion>/manifest.json');
const work = process.env.OTA_WORK ?? path.join(path.dirname(root), 'fitsmen-ota');
const exportDir = path.join(work, 'export');
const pages = path.join(work, 'gh-pages');
const sh = (cmd, cwd = root) => execSync(cmd, { cwd, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, NODE_ENV: 'production' } }).toString();

// 1. Export the app's code and assets exactly as the build embeds them.
fs.rmSync(exportDir, { recursive: true, force: true });
sh(`npx expo export --platform android --clear --output-dir "${exportDir}"`);   // --clear: never ship a stale cached transform
const meta = JSON.parse(fs.readFileSync(path.join(exportDir, 'metadata.json'), 'utf8')).fileMetadata.android;
const expoClient = JSON.parse(sh('npx expo config --type public --json'));

// 2. The pages branch, checked out next to the project.
if (!fs.existsSync(pages)) {
  const has = sh('git ls-remote --heads origin gh-pages').trim();
  if (has) sh(`git worktree add "${pages}" gh-pages`);
  else { sh(`git worktree add --detach "${pages}"`); sh('git checkout --orphan gh-pages', pages); sh('git rm -rf --quiet .', pages); }
}
try { sh('git pull --quiet origin gh-pages', pages); } catch { /* new branch */ }

// 3. Copy files and write the manifest (Expo Updates protocol).
const id = crypto.randomUUID();
const dir = path.join(pages, 'updates', 'android', runtime);
// Keep the files of the 3 newest older updates too: GitHub Pages caches manifest.json for up to 10 minutes, so phones
// may still be sent the previous manifest for a while and must be able to download its files.
if (fs.existsSync(dir)) {
  const old = fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory())
    .map((d) => ({ name: d.name, t: fs.statSync(path.join(dir, d.name)).mtimeMs })).sort((a, b) => b.t - a.t);
  for (const d of old.slice(3)) fs.rmSync(path.join(dir, d.name), { recursive: true, force: true });
}
fs.mkdirSync(path.join(dir, id), { recursive: true });
const MIME = { ttf: 'font/ttf', otf: 'font/otf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4', json: 'application/json', mp3: 'audio/mpeg', wav: 'audio/wav' };
const entry = (rel, ext, contentType) => {
  const buf = fs.readFileSync(path.join(exportDir, rel));
  const out = path.join(id, rel.replace(/[\\/]/g, '_'));
  fs.writeFileSync(path.join(dir, out), buf);
  return {
    hash: crypto.createHash('sha256').update(buf).digest('base64url'),
    key: crypto.createHash('md5').update(buf).digest('hex'),
    contentType, fileExtension: `.${ext}`, url: `${base}/${out.replace(/\\/g, '/')}`,
  };
};
const manifest = {
  id, createdAt: new Date().toISOString(), runtimeVersion: runtime,
  launchAsset: entry(meta.bundle, 'bundle', 'application/javascript'),
  assets: meta.assets.map((a) => entry(a.path, a.ext, MIME[a.ext] ?? 'application/octet-stream')),
  metadata: { message }, extra: { expoClient },
};
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest));
fs.writeFileSync(path.join(pages, '.nojekyll'), '');
fs.writeFileSync(path.join(pages, 'index.html'), '<!doctype html><meta charset="utf-8"><title>FITSMEN updates</title><p>App updates for FITSMEN. Download the app: <a href="https://github.com/monstrouschess/fitsmen/releases/latest/download/FITSMEN.apk">FITSMEN.apk</a></p>');

// 4. Publish.
sh('git add -A', pages);
sh(`git -c user.name="FITSMEN" -c user.email="noreply@users.noreply.github.com" commit --quiet -m "Update ${runtime}: ${message.replace(/"/g, "'")}"`, pages);
sh('git push --quiet origin gh-pages', pages);
console.log(`Published update ${id} for runtime ${runtime}: ${manifest.assets.length} assets. Live at ${base}/manifest.json within a few minutes.`);
