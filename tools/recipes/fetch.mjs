// Downloads every Wikibooks Cookbook recipe (pages using Template:Recipe summary) to tools/recipes/raw.json.
// Wikibooks text is CC BY-SA 4.0; the app credits it and links every recipe to its page. Run: node tools/recipes/fetch.mjs
import fs from 'node:fs';
const UA = { 'User-Agent': 'FITSMEN-recipe-import/0.1 (https://github.com/monstrouschess/fitsmen)' };
const api = async (p) => { const u = new URL('https://en.wikibooks.org/w/api.php'); Object.entries({ format: 'json', formatversion: '2', ...p }).forEach(([k, v]) => u.searchParams.set(k, v)); await new Promise((r) => setTimeout(r, 1500)); for (let i = 0; i < 6; i++) { try { const r = await fetch(u, { headers: UA }); if (r.ok) return r.json(); } catch {} await new Promise((r) => setTimeout(r, 30000 * (i + 1))); } throw new Error('fetch failed'); };
let cont = {}, ids = [];
do { const j = await api({ action: 'query', list: 'embeddedin', eititle: 'Template:Recipe summary', eilimit: 'max', einamespace: '102', ...cont }); ids.push(...j.query.embeddedin.map((p) => p.pageid)); cont = j.continue ?? null; } while (cont);
const out = [];
for (let i = 0; i < ids.length; i += 50) {
  const j = await api({ action: 'query', prop: 'revisions|info', rvprop: 'content|timestamp', rvslots: 'main', inprop: 'url', pageids: ids.slice(i, i + 50).join('|') });
  for (const p of j.query.pages) out.push({ id: p.pageid, title: p.title, url: p.fullurl, rev: p.revisions?.[0]?.timestamp, text: p.revisions?.[0]?.slots?.main?.content ?? '' });
  process.stdout.write(`\r${out.length}/${ids.length}`);
}
fs.writeFileSync(new URL('./raw.json', import.meta.url), JSON.stringify(out));
console.log('\ndone', out.length);
