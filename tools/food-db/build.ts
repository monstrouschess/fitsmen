// Builds the offline Australia + New Zealand product list that ships inside the app.
// Input: the TSV from extract.mjs (Open Food Facts, ODbL). Output: 100 shards in the native module's assets, keyed by the
// last two digits of the barcode (leading zeros removed), one product per line:
//   code \t name \t brand \t quantity \t serving g \t kcal/100g \t protein/100g \t carbs/100g \t fat/100g \t halal \t reason ids \t ingredients?
// The halal column is worked out here with the same Hanafi checker the app uses live (src/lib/halal.ts).
// Usage: npx tsx tools/food-db/build.ts <in.tsv>
import fs from 'node:fs';
import path from 'node:path';
import { halalCheck, STATUS_CODE, REASON_IDS } from '../../src/lib/halal';

const OUT = path.join(__dirname, '../../modules/fitsmen-focus-lock/android/src/main/assets/fooddb');
const lines = fs.readFileSync(process.argv[2], 'utf8').split('\n');
const head = lines[0].split('\t'); const col = (n: string) => head.indexOf(n);
const C = { code: col('code'), name: col('product_name'), brand: col('brands'), qty: col('quantity'), serv: col('serving_quantity'), ing: col('ingredients_text'), labels: col('labels_tags'), adds: col('additives_tags'), kcal: col('energy-kcal_100g'), p: col('proteins_100g'), c: col('carbohydrates_100g'), f: col('fat_100g') };
const clean = (s: string | undefined, max: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (s: string | undefined, max: number) => { const v = Number(s); return s && Number.isFinite(v) && v >= 0 && v <= max ? String(Math.round(v * 10) / 10) : ''; };
export const normCode = (c: string) => c.replace(/\D/g, '').replace(/^0+/, '');

const shards: string[][] = Array.from({ length: 100 }, () => []);
const seen = new Set<string>(); const stats: Record<string, number> = {};
for (const line of lines.slice(1)) {
  if (!line.trim()) continue;
  const f = line.split('\t');
  const code = normCode(f[C.code] ?? '');
  if (code.length < 6 || seen.has(code)) continue;
  const name = clean(f[C.name], 90); const kcal = num(f[C.kcal], 950);
  if (!name && !kcal) continue;
  seen.add(code);
  const ing = f[C.ing] ?? '';
  const h = halalCheck((f[C.labels] ?? '').split(',').filter(Boolean), ing, (f[C.adds] ?? '').split(',').filter(Boolean));
  stats[h.status] = (stats[h.status] ?? 0) + 1;
  const ids = h.reasons.map((r) => REASON_IDS.indexOf(r.what)).filter((i) => i >= 0).join(',');
  const brand = clean((f[C.brand] ?? '').split(',')[0], 40);
  const row = [code, name, brand, clean(f[C.qty], 20), num(f[C.serv], 2000), kcal, num(f[C.p], 100), num(f[C.c], 100), num(f[C.f], 100), STATUS_CODE[h.status], ids, ing.trim() ? '1' : '0'].map((x) => x.replace(/\t/g, ' ')).join('\t');
  shards[Number(code.slice(-2))].push(row);
}
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
let bytes = 0;
shards.forEach((rows, i) => { const body = rows.sort().join('\n') + '\n'; bytes += body.length; fs.writeFileSync(path.join(OUT, `${String(i).padStart(2, '0')}.tsv`), body); });
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify({ products: seen.size, built: new Date().toISOString().slice(0, 10), source: 'Open Food Facts (ODbL), Australia and New Zealand', halal: stats }));
console.log(`${seen.size} products, ${(bytes / 1e6).toFixed(1)} MB`, stats);
