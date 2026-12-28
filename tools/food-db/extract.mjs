// Streams the Open Food Facts bulk export (https://world.openfoodfacts.org/data, ODbL) and keeps products sold in Australia
// or New Zealand, everything with an Australian (93) or New Zealand (94) barcode, and products from the countries whose food
// fills the import shelves there (India, Pakistan, UK, South-East Asia and so on), with the columns FITSMEN needs. Output: one TSV (raw, with ingredients) for build-db.ts.
// Usage: node tools/food-db/extract.mjs <out.tsv>
import https from 'node:https';
import zlib from 'node:zlib';
import readline from 'node:readline';
import fs from 'node:fs';
const URL = 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz';
const KEEP = ['code', 'product_name', 'brands', 'quantity', 'serving_quantity', 'countries_tags', 'ingredients_text', 'labels_tags', 'additives_tags', 'categories_tags', 'energy-kcal_100g', 'proteins_100g', 'carbohydrates_100g', 'fat_100g'];
const out = fs.createWriteStream(process.argv[2]);
out.write(KEEP.join('\t') + '\n');
const IMPORTED = /en:(india|pakistan|bangladesh|sri-lanka|nepal|afghanistan|fiji|united-kingdom|ireland|malaysia|singapore|indonesia|thailand|vietnam|philippines|hong-kong|taiwan|china|japan|south-korea|turkey|lebanon|united-arab-emirates|saudi-arabia|south-africa)(,|$)/;
let idx = null, seen = 0, kept = 0;
const get = (u) => https.get(u, { headers: { 'User-Agent': 'FitnessAppBuild/1.0' } }, (res) => {
  if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return get(res.headers.location); }
  if (res.statusCode !== 200) { console.error('HTTP', res.statusCode); process.exit(1); }
  const rl = readline.createInterface({ input: res.pipe(zlib.createGunzip()), crlfDelay: Infinity });
  rl.on('line', (line) => {
    const f = line.split('\t');
    if (!idx) { idx = KEEP.map((k) => f.indexOf(k)); if (idx.some((i) => i < 0)) { console.error('missing column', KEEP.filter((_, n) => idx[n] < 0)); process.exit(1); } return; }
    seen++;
    const c = f[idx[5]] || '';
    const local = /en:australia|en:new-zealand/.test(c) || /^0*9[34]\d{11}$/.test(f[idx[0]] || '');
    if (!local && !IMPORTED.test(c)) return;
    kept++;
    out.write(idx.map((i) => (f[i] || '').replace(/[\t\r\n]/g, ' ')).join('\t') + '\n');
    if (kept % 10000 === 0) console.log(`kept ${kept} of ${seen}`);
  });
  rl.on('close', () => { out.end(); console.log(`done: kept ${kept} of ${seen}`); });
}).on('error', (e) => { console.error(e.message); process.exit(1); });
get(URL);
