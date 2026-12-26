// Renders the 3D exercise demos with your own graphics card (headless Chrome) and ffmpeg. Original artwork, nothing downloaded.
//   node tools/demo3d/render.mjs                     all videos and posters into assets/
//   node tools/demo3d/render.mjs --ids squat,plank   only these
//   node tools/demo3d/render.mjs --sheet out.jpg     contact sheet of still poses, to check the movements
import http from 'node:http'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn, execFileSync } from 'node:child_process';
const arg = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; };
const root = process.cwd(), here = path.join(root, 'tools/demo3d'), sheet = arg('sheet'), size = arg('size') ?? (sheet ? '300' : '640'), fps = 30;
const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'demo3d-')); const prof = path.join(tmp, 'profile'); fs.mkdirSync(prof);
const enc = new Map(); let child; const posterAt = { stretch: 0.42, breathe: 0.5, jacks: 0.17, highknees: 0.083, climbers: 0.083 };
const waitFor = (p) => new Promise((ok, no) => p.on('close', (c) => (c ? no(new Error('ffmpeg ' + c)) : ok())));
const finish = (code) => { child?.kill(); server.close(); setTimeout(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} process.exit(code); }, 700); };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'GET') { const f = path.join(here, path.basename(u.pathname)); if (!fs.existsSync(f)) { res.writeHead(404).end(); return; } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }).end(fs.readFileSync(f)); return; }
  const parts = []; req.on('data', (d) => parts.push(d)).on('end', async () => {
    const buf = Buffer.concat(parts), id = u.searchParams.get('id'), i = +u.searchParams.get('i');
    if (u.pathname === '/frame' && sheet) fs.writeFileSync(path.join(tmp, `${id}-${i}.jpg`), buf);
    else if (u.pathname === '/frame') {
      if (!enc.has(id)) { const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(fps), '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(root, `assets/videos/${id}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] }); enc.set(id, p); }
      if (i === Math.round((posterAt[id] ?? 0.21) * +u.searchParams.get('n'))) { const j = path.join(tmp, id + '.jpg'); fs.writeFileSync(j, buf); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', j, '-filter_complex', '[0:v]scale=320:320:flags=lanczos,palettegen=max_colors=128[p];[0:v]scale=320:320:flags=lanczos[s];[s][p]paletteuse=dither=bayer:bayer_scale=4', path.join(root, `assets/posters/${id}.png`)]); }
      const p = enc.get(id); if (!p.stdin.write(buf)) await new Promise((r) => p.stdin.once('drain', r));
    } else if (u.pathname === '/end') { const p = enc.get(id); p.stdin.end(); await waitFor(p); console.log(id, Math.round(fs.statSync(path.join(root, `assets/videos/${id}.mp4`)).size / 1024) + ' KB'); }
    else if (u.pathname === '/error') { console.error('ERROR', buf.toString()); res.end(); finish(1); return; }
    else if (u.pathname === '/done') {
      if (sheet) { const files = fs.readdirSync(tmp).filter((f) => f.endsWith('.jpg')); const ids = [...new Set(files.map((f) => f.replace(/-\d+\.jpg$/, '')))]; const order = (arg('ids') ?? ids.join()).split(','); let k = 0; for (const d of order) for (let q = 0; fs.existsSync(path.join(tmp, `${d}-${q}.jpg`)); q++) fs.copyFileSync(path.join(tmp, `${d}-${q}.jpg`), path.join(tmp, `s${String(k++).padStart(4, '0')}.jpg`)); const cols = +(arg('cols') ?? 4); execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(tmp, 's%04d.jpg'), '-vf', `tile=${cols}x${Math.ceil(k / cols)}`, '-frames:v', '1', '-q:v', '3', sheet]); console.log('rows:', order.join(', ')); }
      console.log('done in', u.searchParams.get('ms'), 'ms on', u.searchParams.get('gpu')); res.end(); finish(0); return;
    }
    res.end('ok');
  });
});
server.listen(0, '127.0.0.1', () => {
  const qs = new URLSearchParams({ size, fps, aa: arg('aa') ?? '2', ...(arg('ids') ? { ids: arg('ids') } : {}), ...(sheet ? { mode: 'sheet', ...(arg('us') ? { us: arg('us') } : {}) } : {}) });
  child = spawn(chrome, ['--headless=new', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run', '--disable-background-timer-throttling', `--user-data-dir=${prof}`, `http://127.0.0.1:${server.address().port}/render.html?${qs}`], { stdio: 'ignore' });
});
