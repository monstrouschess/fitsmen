// Halal check, Hanafi madhhab (Sunni), from a product's labels, additive codes and ingredients text.
// Used live (barcode, photo of the ingredients) and at build time for the offline AU/NZ product list, so both give the
// same answer. It is a guide from the label, not a fatwa or a certificate: recipes change and lists can be incomplete.
//
// Rulings used (Hanafi):
// - Not halal: pork and its products; khamr and intoxicating drinks as ingredients (wine, beer, spirits); blood;
//   insects and insect dyes (carmine, E120) — only locusts are permitted; sea creatures other than fish (crab, lobster,
//   squid, octopus, mussels, oysters, clams, scallops) — in the Hanafi school only fish is permitted from the sea.
// - Scholars differ: prawns and shrimp (Hanafi scholars differ on whether they count as fish: some permit, some hold
//   them makrooh); alcohol used only as a solvent or carrier in small amounts (vanilla extract, flavour extracts) — many
//   later Hanafi scholars permit non-khamr alcohol that does not intoxicate; animal rennet — Imam Abu Hanifa held rennet
//   pure even from an animal not slaughtered Islamically.
// - Doubtful (avoid unless certified halal): gelatine and other animal-possible ingredients whose source is not stated
//   (E471 and similar emulsifiers, glycerol, stearates, L-cysteine, pepsin, shellac); meat and poultry, which need
//   Islamic slaughter (zabiha) that only certification can show; animal fat.
// - Halal: nothing above found. In fiqh the default for food is permissibility.
export type HalalLevel = 'certified' | 'halal' | 'differ' | 'doubtful' | 'haram' | 'unknown';
export type HalalReason = { level: 'haram' | 'doubtful' | 'differ'; what: string; why: string };
export type HalalResult = { status: HalalLevel; reasons: HalalReason[]; madhhab: 'hanafi' };

export const HALAL_TITLE: Record<HalalLevel, string> = {
  certified: 'Halal certified', halal: 'Halal', differ: 'Scholars differ', doubtful: 'Doubtful (mushbooh)', haram: 'Not halal', unknown: 'Not enough information',
};
export const HALAL_SUB: Record<HalalLevel, string> = {
  certified: 'The pack data shows a halal certification.',
  halal: 'Nothing doubtful in the ingredients. Not certified, so check the pack if it matters to you.',
  differ: 'Hanafi scholars differ on something in it. Many permit it, some hold it makrooh. Your choice.',
  doubtful: 'Has something that may come from a non-halal source. Avoid unless it is certified halal.',
  haram: 'Has an ingredient that is not halal in the Hanafi madhhab.',
  unknown: 'No ingredients list. Scan the ingredients with the camera to check it.',
};
export const HALAL_DISCLAIMER = 'Hanafi rulings, read from the label and ingredients. A guide, not a fatwa or a certificate. Recipes change, so check the pack and its halal logo (for example AFIC, ICCV, FIANZ) when it matters.';

type Rule = { re: RegExp; level: HalalReason['level']; what: string; why: string; animal?: boolean };
const R = (re: RegExp, level: HalalReason['level'], what: string, why: string, animal = false): Rule => ({ re, level, what, why, animal });

const RULES: Rule[] = [
  // ---- not halal ----
  R(/\b(pork|pig|pigs|swine|porcine|bacon|lard|pancetta|prosciutto|gammon|guanciale|speck)\b/i, 'haram', 'pork', 'Pork and anything from the pig is not halal.', true),
  R(/\bhams?\b(?!burger)/i, 'haram', 'ham', 'Ham is pork.', true),
  R(/\b(wine|beer|lager|stout|ale|rum|brandy|cognac|whisk(e)?y|bourbon|vodka|gin|tequila|liqueurs?|sherry|port wine|sake|mirin|champagne|marsala|kirsch|amaretto|cider|mead|spirits?)\b/i, 'haram', 'alcoholic drink', 'An alcoholic drink as an ingredient (khamr or intoxicant) is not halal.'),
  R(/\b(blood|blood plasma)\b/i, 'haram', 'blood', 'Blood is not halal.', true),
  R(/\b(carmine|cochineal|carminic acid|e\s?-?120)\b/i, 'haram', 'carmine (E120)', 'Made from insects. In the Hanafi school, insects other than locusts are not halal.', true),
  R(/\b(insects?|cricket (?:powder|flour)|mealworms?|silkworm)\b/i, 'haram', 'insects', 'In the Hanafi school, insects other than locusts are not halal.', true),
  R(/\b(crabs?|lobsters?|crayfish|yabbies?|oysters?|mussels?|clams?|scallops?|squid|calamari|octopus|cuttlefish|abalone|pipis?|cockles?|sea urchins?|escargots?|snails?|frogs?|krill)\b/i, 'haram', 'sea creature that is not fish', 'In the Hanafi school, only fish is halal from the sea.', true),
  // ---- scholars differ (some Hanafi scholars: makrooh) ----
  R(/\b(prawns?|shrimps?)\b/i, 'differ', 'prawns or shrimp', 'Hanafi scholars differ: some count prawns as fish and permit them, others hold them makrooh.', true),
  R(/\b(vanilla extract|(?:natural )?extract of vanilla|flavou?r(?:ing)? extract|alcohol(?:-based)? (?:as )?(?:a )?(?:carrier|solvent))\b/i, 'differ', 'extract made with alcohol', 'Alcohol used only as a solvent, in amounts that cannot intoxicate: many later Hanafi scholars permit it, others avoid it.'),
  R(/\b(animal rennet|rennet)\b/i, 'differ', 'rennet', 'Imam Abu Hanifa held rennet pure even from an animal not slaughtered Islamically; some later scholars avoid it unless it is microbial or from a halal animal.', true),
  // ---- doubtful unless certified ----
  R(/\b(ethanol|ethyl alcohol|alcohol)\b/i, 'doubtful', 'alcohol', 'Alcohol from an unstated source (it may come from wine). Avoid unless certified halal.'),
  R(/\b(gelatine?|gelatin|e\s?-?441)\b/i, 'doubtful', 'gelatine', 'Gelatine is usually from pork or from cattle not slaughtered Islamically. Avoid unless it says halal, fish or plant-based.', true),
  R(/\b(chorizo|salami|pepperoni|mortadella|kabana|cabanossi|kransky|frankfurt(?:er)?s?|hot ?dogs?|saveloys?|cocktail sausages?)\b/i, 'doubtful', 'processed meat', 'Often made with pork, and the meat needs Islamic slaughter. Avoid unless certified halal.', true),
  R(/\b(chicken|beef|lamb|mutton|hogget|veal|turkey|duck|goat|venison|kangaroo|rabbit|meat|poultry|mince|sausages?)\b/i, 'doubtful', 'meat or poultry', 'Meat needs Islamic slaughter (zabiha), which only a halal certification can show.', true),
  R(/\b(animal fat|animal shortening|tallow|suet|dripping|beef fat|chicken fat|animal oil)\b/i, 'doubtful', 'animal fat', 'Animal fat needs a halal animal slaughtered Islamically.', true),
  R(/\b(pepsin|animal enzymes?|lipase)\b/i, 'doubtful', 'animal enzyme', 'Often from pigs. Avoid unless certified halal.', true),
  R(/\b(l-?cysteine|cystine|e\s?-?92[01])\b/i, 'doubtful', 'L-cysteine (E920)', 'Can be made from feathers or hair. Avoid unless certified halal.', true),
  R(/\b(shellac|e\s?-?904|confectioner'?s glaze)\b/i, 'doubtful', 'shellac (E904)', 'An insect resin. Hanafi scholars are cautious about it.', true),
  R(/\b(bone (?:phosphate|char|meal)|e\s?-?542)\b/i, 'doubtful', 'bone phosphate (E542)', 'Made from animal bones. Avoid unless certified halal.', true),
  R(/\b(e\s?-?47[0-57-9][a-f]?|mono-? ?(?:and|&) ?di-? ?glycerides?(?: of fatty acids)?|polysorbates?|e\s?-?43[2-6]|e\s?-?48[1-3]|e\s?-?49[1-5]|sodium stearoyl lactylate|e\s?-?422|glycerol|glycerine?|stearic acid|e\s?-?570|(?:magnesium|calcium) stearates?|e\s?-?572)\b/i, 'doubtful', 'emulsifier or fatty-acid additive (E471 and similar)', 'Can be made from animal fat (including pork) or from plants; the label does not say which. Avoid unless it says vegetable or certified halal.', true),
];

// Words that cancel a match nearby (e.g. "pork-free", "alcohol-free", "vegetable glycerol", "microbial rennet").
const PLANT_NEAR = /\b(veg(?:etable|an|etarian)?|plant|plants|soy|soya|sunflower|palm|rapeseed|canola|coconut|microbial|non-animal|fish|marine|halal|agar|pectin|seaweed|wood|rosin|castor)\b/i;
const NEGATED = /\b(free|no|without|non|nil|0%)\b/i;

// Australian and NZ labels write additives as bare numbers: "colour (120)", "emulsifiers (471, 322)", "glazing agent (904)".
const CLASS = /\b(colou?rs?|emulsifiers?|stabili[sz]ers?|thickeners?|glazing agents?|flour treatment agents?|humectants?|food acids?|acidity regulators?|anti-?caking agents?|flavou?r enhancers?|preservatives?|antioxidants?|raising agents?|firming agents?|sweeteners?|gelling agents?|bulking agents?|mineral salts?|vegetable gums?)\s*\(([^)]*)\)/gi;
const eNumbers = (t: string) => t.replace(CLASS, (all, cls: string, inner: string) => `${cls} (${inner.replace(/(^|[\s,(])(\d{3,4}[a-f]?)\b/gi, '$1E$2')})`);

function scrub(text: string): string {
  return eNumbers(text)
    .replace(/\b(wine|beer|cider|malt|spirit|rice wine|sherry)\s+vinegar\b/gi, 'vinegar')   // vinegar from wine: halal by istihala (Hanafi)
    .replace(/\bsugar alcohols?\b/gi, 'polyols')
    .replace(/\b[a-z]+[- ]free\b/gi, '')
    .replace(/\b(made|product|produced|packed|grown) (in|of) turkey\b/gi, '')
    .replace(/\b(blood orange|fruit mince|mince pies?|sweet mince)\b/gi, (m) => m.replace(/ /g, '_'))
    .replace(/\bnon[- ]alcoholic\b/gi, '')
    .replace(/\b(hamburger|graham|champignons?|shiitake|ginger|ginseng|aleppo|pale|kale|scale)\b/gi, (m) => m.replace(/./g, '_'))
    .replace(/\b(peanut|cocoa|shea|nut|seed) butter\b/gi, '$1_butter')
    .replace(/\b(coconut|soy|almond|oat|rice) milk\b/gi, '$1_milk');
}

/** True when a plant/halal word sits right next to the match (same bracket or a few words away). */
function plantNear(text: string, index: number, len: number): boolean {
  const before = text.slice(Math.max(0, index - 28), index), after = text.slice(index + len, index + len + 28);
  return PLANT_NEAR.test(before) || PLANT_NEAR.test(after);
}
function negatedNear(text: string, index: number): boolean {
  return NEGATED.test(text.slice(Math.max(0, index - 12), index));
}

const additive = (tag: string) => tag.replace(/^en:/, '').replace(/^e/, 'E').toUpperCase();

/**
 * labels: Open Food Facts labels tags (or words like "halal" read from a photo). additives: tags like "en:e471".
 * ingredients: free text (label, OCR). Returns the overall status and the reasons, strongest first.
 */
export function halalCheck(labels: unknown, ingredients: string | undefined | null, additives?: unknown): HalalResult {
  const tags = Array.isArray(labels) ? labels.map((t) => String(t).toLowerCase()) : [];
  const certified = tags.some((t) => /(^|:|-)halal\b/.test(t) && !/not-halal|non-halal/.test(t));
  const vegan = tags.some((t) => /(^|:)vegan$/.test(t));
  const vegetarian = vegan || tags.some((t) => /(^|:)vegetarian$/.test(t));
  const raw = (ingredients ?? '').trim();
  const adds = Array.isArray(additives) ? additives.map((a) => additive(String(a))) : [];
  if (!raw && !adds.length) return { status: certified ? 'certified' : 'unknown', reasons: [], madhhab: 'hanafi' };

  const text = scrub(`${raw} ${adds.join(' ')}`);
  const found = new Map<string, HalalReason>();
  for (const rule of RULES) {
    const re = new RegExp(rule.re.source, 'gi');
    for (let m = re.exec(text); m; m = re.exec(text)) {
      if (negatedNear(text, m.index)) continue;
      if (rule.animal && (vegan || (vegetarian && rule.level !== 'haram')) && rule.what !== 'alcoholic drink') continue;   // a vegan label rules out animal sources
      if (rule.level !== 'haram' && rule.animal && plantNear(text, m.index, m[0].length)) continue;   // "vegetable E471", "halal gelatine", "fish gelatine"
      if (rule.what === 'alcohol' && [...found.values()].some((f) => f.what === 'alcoholic drink' || f.what === 'extract made with alcohol')) continue;
      if (rule.what === 'meat or poultry' && /^\W*(?:'?s\s*)?(milk|cheese|yog|eggs?|curd|butter|cream|whey)/i.test(text.slice(m.index + m[0].length, m.index + m[0].length + 14))) continue;   // goat's milk, duck eggs
      if (rule.what === 'meat or poultry' && /\b(flavou?r(?:ed|ing)?|style|free)\b/i.test(text.slice(m.index + m[0].length, m.index + m[0].length + 12)) && !/\b(meat|chicken|beef) (stock|extract|fat|powder|broth)/i.test(text)) continue;   // "chicken flavour" with no meat in it
      if (!found.has(rule.what)) found.set(rule.what, { level: rule.level, what: rule.what, why: rule.why });
      break;
    }
  }
  const reasons = [...found.values()].sort((a, b) => rank(b.level) - rank(a.level));
  const worst = reasons[0]?.level;
  let status: HalalLevel = worst === 'haram' ? 'haram' : worst === 'doubtful' ? 'doubtful' : worst === 'differ' ? 'differ' : 'halal';
  if (certified) {
    // A certifier checks the sources, so doubtful sources and differences are settled. A clear haram word stays a warning.
    status = worst === 'haram' ? 'doubtful' : 'certified';
    if (worst === 'haram') reasons.unshift({ level: 'doubtful', what: 'halal label', why: 'Labelled halal, but the ingredients list mentions something that is not. Check the pack and its certificate.' });
  }
  return { status, reasons, madhhab: 'hanafi' };
}
const rank = (l: HalalReason['level']) => (l === 'haram' ? 3 : l === 'doubtful' ? 2 : 1);

/** Compact codes for the offline product list: status letter + reason ids. */
export const STATUS_CODE: Record<HalalLevel, string> = { certified: 'C', halal: 'H', differ: 'D', doubtful: 'M', haram: 'X', unknown: 'U' };
export const CODE_STATUS: Record<string, HalalLevel> = Object.fromEntries(Object.entries(STATUS_CODE).map(([k, v]) => [v, k])) as Record<string, HalalLevel>;
export const REASON_IDS: string[] = ['halal label', ...RULES.map((r) => r.what)].filter((w, i, a) => a.indexOf(w) === i);
export const reasonById = (id: number): HalalReason | null => {
  const what = REASON_IDS[id]; if (!what) return null;
  if (what === 'halal label') return { level: 'doubtful', what, why: 'Labelled halal, but the ingredients list mentions something that is not. Check the pack and its certificate.' };
  const r = RULES.find((x) => x.what === what)!; return { level: r.level, what: r.what, why: r.why };
};
