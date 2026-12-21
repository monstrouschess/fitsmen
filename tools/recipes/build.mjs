// Builds the offline halal recipe library from tools/recipes/raw.json (see fetch.mjs).
// Source: Wikibooks Cookbook (https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents), CC BY-SA 4.0. Every recipe keeps
// a link to its page, and the app credits Wikibooks. Text is cleaned (links, templates and markup removed) but not rewritten.
//
// Halal (Hanafi): recipes with pork, alcohol, gelatin, shellfish other than fish (crab, lobster, mussels, prawns and so on;
// prawns are left out because scholars differ), frogs, snails and other non-halal animals are left out completely. There is
// no switch to show them. Recipes with meat say "Use halal (zabiha) meat". Wine and cider vinegar are kept (vinegar is halal
// in the Hanafi school). Vanilla extract is kept with a note (Hanafi scholars allow non-grape, non-date alcohol in tiny
// amounts that do not intoxicate; vanilla powder is the alternative).
//
// Output (module assets, read by RecipeDb.kt): recipes/index.json (one compact row per recipe for filtering) and
// recipes/NN.json (full recipe text, 40 shards). Run: node tools/recipes/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const raw = JSON.parse(fs.readFileSync(path.join(here, 'raw.json'), 'utf8'));
const outDir = path.join(here, '../../modules/fitsmen-focus-lock/android/src/main/assets/recipes');
const SHARDS = 40;

/* ---------------- Wikitext to plain text ---------------- */
function clean(s) {
  let t = s;
  t = t.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  // {{convert|200|g|oz}} and similar: keep the first value and unit
  t = t.replace(/\{\{\s*(?:convert|cvt)\s*\|([^|}]+)\|([^|}]+)[^}]*\}\}/gi, '$1 $2');
  t = t.replace(/\{\{\s*(?:frac)\s*\|([^|}]+)\|([^|}]+)\|([^|}]+)\}\}/gi, '$1 $2/$3').replace(/\{\{\s*frac\s*\|([^|}]+)\|([^|}]+)\}\}/gi, '$1/$2');
  for (let i = 0; i < 3; i++) t = t.replace(/\{\{[^{}]*\}\}/g, '');
  t = t.replace(/\[\[(?:File|Image):[^\]]*(\[\[[^\]]*\]\][^\]]*)*\]\]/gi, '');
  t = t.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1');
  t = t.replace(/\[https?:\/\/\S+\s+([^\]]+)\]/g, '$1').replace(/\[https?:\/\/[^\]]+\]/g, '');
  t = t.replace(/'''?/g, '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '');
  t = t.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&ndash;/g, '–').replace(/&deg;/g, '°').replace(/&frac12;/g, '½').replace(/&frac14;/g, '¼').replace(/&frac34;/g, '¾');
  return t.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();
}

/** Level-2 sections: { name: body }. Level-3 headings stay inside as "=== x ===" lines. */
function sections(text) {
  const out = {}; let cur = '_intro'; out[cur] = [];
  for (const line of text.split('\n')) {
    const m = line.match(/^==\s*([^=].*?)\s*==\s*$/);
    if (m) { cur = m[1].toLowerCase(); out[cur] = out[cur] ?? []; continue; }
    out[cur].push(line);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join('\n')]));
}
/** List lines (* or #) with "=== group ===" headings turned into "# Group" markers. */
function listItems(body) {
  const items = [];
  for (const line of body.split('\n')) {
    const h = line.match(/^===+\s*(.+?)\s*===+\s*$/);
    if (h) { const g = clean(h[1]); if (g) items.push('# ' + g); continue; }
    const m = line.match(/^[*#:]+\s*(.*)$/);
    if (m) { const c = clean(m[1]); if (c && c.length > 1) items.push(c); }
  }
  return items;
}

/* ---------------- Halal (Hanafi) ---------------- */
const HARAM = [
  [/\b(pork|pig'?s?|piglet|suckling|hog|boar|swine|bacon|lardons?|lard|ham|hams|gammon|prosciutto|pancetta|guanciale|speck|chorizo|chouri[cç]o|salami|pepperoni|mortadella|capicola|coppa|soppressata|bologna|kielbasa|bratwurst|knackwurst|andouille|frankfurters?|wieners?|hot ?dogs?|spam|char siu|carnitas|porchetta|chicharr[oó]n|pork crackling|cracklings|pork rinds?|trotters?|hocks?|black pudding|blood sausage|boudin|sausages?|liverwurst|pâté|pate de campagne|chitterlings|scrapple|rillettes|cotechino|nduja|lap cheong|tasso|salt pork|fatback|spare ?ribs|baby back)\b/i, 'pork'],
  [/\b(gelatine?|jell-?o|jelly crystals|marshmallows?|aspic)\b/i, 'gelatin'],
  [/\b(wines?|beers?|ales?|lagers?|stouts?|porter|rum|brandy|cognac|armagnac|calvados|vodka|gin|whiske?y|bourbon|scotch|tequila|mezcal|liqueurs?|kahl[uú]a|amaretto|grand marnier|cointreau|triple sec|curaçao|curacao|schnapps|sherry|marsala|madeira|vermouth|champagne|prosecco|cava|cider|perry|mead|absinthe|ouzo|sambuca|raki|arak|soju|sake|shochu|baijiu|mirin|shaoxing|kirsch|eau de vie|framboise|limoncello|frangelico|baileys|irish cream|bitters|sangria|port|alcohol|alcoholic|liquor|spirits|margarita|mojito|daiquiri|eggnog|wassail|hard cider)\b/i, 'alcohol'],
  [/\b(shrimps?|prawns?|crabs?|crabmeat|lobsters?|crayfish|crawfish|langoustines?|scampi|mussels?|oysters?|clams?|cockles?|scallops?|squid|calamari|octopus|cuttlefish|sea urchin|uni|abalone|conch|whelks?|periwinkles?|escargots?|snail meat|shellfish|mixed seafood|seafood mix)\b/i, 'shellfish'],
  [/\b(frogs?|frog legs|turtles?|alligators?|crocodiles?|horse ?meat|horse|donkey|snake meat|insects?|crickets|grubs|dog meat|bushmeat|bear meat|(pig'?s?|pork|cow'?s?|duck|goat|animal|chicken) blood|blood (sausage|pudding))\b/i, 'animal'],
];
// Allowed although a word above matches: vinegar, ginger ale, root beer, "port" as in airport, "punch" as in hole punch, etc.
const ALLOW = /\b(scotch bonnets?|scotch bonnet peppers?|butterscotch|halal [a-z ]{0,25}?(sausages?|bacon|hot ?dogs?|pepperoni|salami|chorizo|ham|marshmallows?)|vegetarian oyster sauce|(vegan|seitan|vegetarian|veggie|plant-based|tofu|soy) [a-z ]{0,20}?(bratwurst|sausages?|bacon|hot ?dogs?|pepperoni|chorizo)|seitan|wine vinegar|cider vinegar|sherry vinegar|rice vinegar|malt vinegar|ginger ale|root beer|ginger beer|birch beer|apple cider vinegar|non-?alcoholic|alcohol-free|imitation (rum|brandy) flavou?ring|rum flavou?ring|vegetarian sausages?|veggie sausages?|halal (sausages?|hot ?dogs?|pepperoni|salami|bacon|gelatine?|marshmallows?)|(chicken|beef|lamb|turkey|veal|mutton|halal) (sausages?|hot ?dogs?|frankfurters?|bacon|ham|salami|pepperoni|bologna|spare ?ribs|ribs)|beef (short )?ribs|lamb ribs|merguez|sujuk|sucuk|soy sauce|fruit punch|punch (down|the dough)|port salut|vanilla extract|vanilla essence|almond extract|lemon extract|peppermint extract|orange extract|extract|blood orange|blood oranges|horseradish|seafood seasoning|shrimp paste-free)\b/gi;
const CATEGORY_HARAM = /^(Recipes using (pork|ground pork|wine|beer|brandy|rum|shrimp|crab|crayfish|crawfish|mussel|clam|lobster|scallop|squid|octopus|gelatin|vodka|whisky|whiskey|bourbon|sake|mirin|sherry|liqueur|cognac|champagne|gin|tequila|prawn)|Recipes for alcoholic beverages|Pork recipes|Duplicate recipes)$/i;
/**
 * Halal swaps for side ingredients, shown on the recipe as "Made halal: …". Only when the swapped thing is not the
 * dish itself (not in the title). Ground crayfish (a Nigerian seasoning) is left out, as it is not halal in the Hanafi school.
 * [regex, ingredient text, step text, note]
 */
const SUBS = [
  [/\b(bacon (fat|grease|drippings?))\b/gi, 'oil or butter', 'oil', 'Bacon fat → oil or butter'],
  [/\b(?<!(turkey|beef|halal|vegan|veggie) )(bacon|pancetta)\b/gi, 'halal beef or turkey bacon', 'halal bacon', 'Bacon → halal beef or turkey bacon'],
  [/\b(?<!(turkey|chicken|beef|halal|vegan|veggie|vegetarian) )(pork |breakfast |italian |smoked |link )?sausages\b/gi, 'halal beef or chicken sausages', 'halal sausages', 'Sausage → halal beef or chicken sausage'],
  [/\b(?<!(turkey|chicken|beef|halal|vegan|veggie|vegetarian) )(pork |breakfast |italian |smoked |link )?sausage\b/gi, 'halal beef or chicken sausage', 'halal sausage', 'Sausage → halal beef or chicken sausage'],
  [/\b(?<!(beef|halal|chicken|turkey) )(hot ?dogs?|frankfurters?|wieners?)\b/gi, 'halal beef hot dogs', 'halal hot dogs', 'Hot dogs → halal beef hot dogs'],
  [/\b(?<!(beef|halal|turkey) )pepperoni\b/gi, 'halal beef pepperoni', 'halal pepperoni', 'Pepperoni → halal beef pepperoni'],
  [/\b(?<!(beef|halal|turkey) )salami\b/gi, 'halal beef salami', 'halal salami', 'Salami → halal beef salami'],
  [/\b(?<!(beef|halal) )chorizo\b/gi, 'halal beef chorizo', 'halal chorizo', 'Chorizo → halal beef chorizo'],
  [/\b(?<!(turkey|halal) )(cooked |smoked |deli |diced )?ham\b(?! hock)/gi, 'halal turkey ham', 'halal turkey ham', 'Ham → halal turkey ham'],
  [/\blard\b/gi, 'butter or vegetable shortening', 'butter or shortening', 'Lard → butter or vegetable shortening'],
  [/\b(?<!halal )(mini )?marshmallows?\b/gi, 'halal marshmallows', 'halal marshmallows', 'Marshmallows → halal marshmallows'],
  [/\boyster sauce\b/gi, 'vegetarian oyster sauce (made from mushrooms)', 'vegetarian oyster sauce', 'Oyster sauce → vegetarian (mushroom) oyster sauce'],
];
const DROP_LINE = [[/\b(ground|dried|powdered) (crayfish|crawfish)\b|\bcrayfish (powder|ground)\b/i, 'Ground crayfish left out (not halal in the Hanafi school)']];
function makeHalal(title, ing, steps) {
  const notes = new Set();
  const sub = (line, which) => SUBS.reduce((t, [re, a, b, note]) => {
    re.lastIndex = 0;
    if (!re.test(t) || re.test(title)) { re.lastIndex = 0; return t; }
    re.lastIndex = 0; notes.add(note); return t.replace(re, which === 'ing' ? a : b);
  }, line);
  const outIng = [];
  for (const line of ing) {
    const drop = DROP_LINE.find(([re]) => re.test(line));
    if (drop && !line.startsWith('# ')) { notes.add(drop[1]); continue; }
    outIng.push(line.startsWith('# ') ? line : sub(line, 'ing'));
  }
  const outSteps = steps.map((l) => (l.startsWith('# ') ? l : sub(l, 'step').replace(/\b(ground )?crayfish\b/gi, '').replace(/\s+,/g, ',').replace(/\s{2,}/g, ' ')));
  return { ing: outIng, steps: outSteps, notes: [...notes] };
}

function halalCheck(text) {
  const t = text.replace(ALLOW, ' ');
  for (const [re, why] of HARAM) { const m = t.match(re); if (m) return { ok: false, why, word: m[0] }; }
  return { ok: true };
}
const MEAT = /\b(chicken|beef|lamb|mutton|goat|veal|turkey|duck|goose|venison|quail|pheasant|rabbit|meat|mince|steak|brisket|oxtail|liver|kidneys?|tripe|suet|bone broth|meatballs?|burgers?|kebabs?|kofta|shawarma)\b/i;

/* ---------------- What you have: food groups and items ---------------- */
// Each item: [key, label, group, regex]. Pantry things (salt, oil, spices, herbs, sugar, stock, sauces) are not counted.
const FOODS = [
  ['tomato', 'Tomatoes', 'veg', /\btomato(es)?\b(?! (paste|sauce|purée|puree|ketchup))|\bpassata\b|\bchopped tomatoes\b/i],
  ['onion', 'Onions', 'veg', /\b(onions?|shallots?|scallions?|spring onions?|green onions?)\b(?! powder)/i],
  ['garlic', 'Garlic', 'veg', /\bgarlic\b(?! (powder|salt|granules))/i],
  ['potato', 'Potatoes', 'veg', /\bpotato(es)?\b(?! (starch|flour|chips))/i],
  ['carrot', 'Carrots', 'veg', /\bcarrots?\b/i],
  ['capsicum', 'Capsicum (peppers)', 'veg', /\b(bell peppers?|capsicums?|sweet peppers?|(red|green|yellow|orange) peppers?)\b/i],
  ['chilli', 'Fresh chillies', 'veg', /\b(chill?i(es)?|chile(s)?|jalape[nñ]os?|habaneros?|scotch bonnets?|serranos?|green chil)\b(?! (powder|flakes|sauce|paste|oil))/i],
  ['spinach', 'Spinach and leafy greens', 'veg', /\b(spinach|kale|chard|collard|silverbeet|greens|bok choy|pak choi)\b/i],
  ['cabbage', 'Cabbage', 'veg', /\bcabbage\b/i],
  ['lettuce', 'Lettuce', 'veg', /\b(lettuce|rocket|arugula|salad leaves|mixed greens)\b/i],
  ['cucumber', 'Cucumber', 'veg', /\bcucumbers?\b/i],
  ['mushroom', 'Mushrooms', 'veg', /\bmushrooms?\b/i],
  ['broccoli', 'Broccoli', 'veg', /\bbroccoli\b/i],
  ['cauliflower', 'Cauliflower', 'veg', /\bcauliflower\b/i],
  ['zucchini', 'Zucchini', 'veg', /\b(zucchini|courgettes?)\b/i],
  ['eggplant', 'Eggplant', 'veg', /\b(eggplants?|aubergines?|brinjal)\b/i],
  ['corn', 'Corn', 'veg', /\b(corn|sweetcorn|maize)\b(?!(meal|starch|flour| ?syrup|flakes| tortillas?|bread))/i],
  ['peas', 'Peas', 'veg', /\b(green )?peas\b|\bpetit pois\b/i],
  ['beans_green', 'Green beans', 'veg', /\b(green|string|french|runner) beans\b/i],
  ['celery', 'Celery', 'veg', /\bcelery\b(?! (seed|salt))/i],
  ['leek', 'Leeks', 'veg', /\bleeks?\b/i],
  ['sweetpotato', 'Sweet potato', 'veg', /\b(sweet potato(es)?|kumara|yams?)\b/i],
  ['pumpkin', 'Pumpkin or squash', 'veg', /\b(pumpkin|squash|butternut)\b(?! seeds)/i],
  ['okra', 'Okra', 'veg', /\b(okra|bhindi)\b/i],
  ['avocado', 'Avocado', 'veg', /\bavocados?\b/i],
  ['ginger', 'Fresh ginger', 'veg', /\b(fresh ginger|ginger root|root ginger|ginger,? (grated|minced|peeled|chopped))\b|\b\d+\s*(cm|inch)[^,]*ginger\b/i],
  ['lemon', 'Lemons or limes', 'fruit', /\b(lemons?|limes?)\b(?! (zest|extract|pepper|grass))|\blemon zest\b/i],
  ['apple', 'Apples', 'fruit', /\bapples?\b(?! (cider|juice|sauce|vinegar))/i],
  ['banana', 'Bananas', 'fruit', /\bbananas?\b/i],
  ['orange', 'Oranges', 'fruit', /\b(oranges?|mandarins?|clementines?|tangerines?)\b(?! (juice|zest|extract|blossom|flower))/i],
  ['berries', 'Berries', 'fruit', /\b(strawberr|blueberr|raspberr|blackberr|cranberr|mixed berries)/i],
  ['mango', 'Mango', 'fruit', /\bmangos?(es)?\b/i],
  ['pineapple', 'Pineapple', 'fruit', /\bpineapple\b/i],
  ['coconut', 'Coconut', 'fruit', /\bcoconut\b(?! (oil|milk|cream|water|sugar))/i],
  ['dates', 'Dates', 'fruit', /\bdates\b|\bmedjool\b/i],
  ['dried', 'Raisins or dried fruit', 'fruit', /\b(raisins?|sultanas?|currants|dried (fruit|apricots?|figs?|cranberries))\b/i],
  ['stonefruit', 'Peaches, plums or cherries', 'fruit', /\b(peach(es)?|plums?|cherr(y|ies)|apricots?|nectarines?)\b/i],
  ['pear', 'Pears', 'fruit', /\bpears?\b/i],
  ['grapes', 'Grapes', 'fruit', /\bgrapes\b/i],
  ['chicken', 'Chicken', 'meat', /\bchicken\b(?! (stock|broth|bouillon|cubes?|fat|seasoning))/i],
  ['beef', 'Beef (pieces or steak)', 'meat', /\b(beef|steak|brisket|veal|oxtail|sirloin|chuck|rump|stewing meat)\b(?! (stock|broth|bouillon|cubes?|mince|ground))/i],
  ['mince', 'Mince (ground meat)', 'meat', /\b(mince|minced (beef|lamb|meat)|ground (beef|lamb|meat|turkey|chicken|veal)|hamburger meat|keema)\b/i],
  ['lamb', 'Lamb, mutton or goat', 'meat', /\b(lamb|mutton|goat)\b(?! (stock|broth))/i],
  ['turkey', 'Turkey or duck', 'meat', /\b(turkey|duck|goose|quail)\b(?! (stock|broth))/i],
  ['fish', 'Fish', 'fish', /\b(fish|cod|hake|haddock|tilapia|catfish|snapper|bass|trout|mackerel|sardines?|herring|basa|barramundi|whiting|pollock|halibut|sole|perch|carp|stockfish|dryfish|dried fish|anchov(y|ies))\b(?! (sauce|stock))/i],
  ['salmon', 'Salmon', 'fish', /\bsalmon\b/i],
  ['tuna', 'Tuna', 'fish', /\btuna\b/i],
  ['egg', 'Eggs', 'dairy', /\beggs?\b(?! ?plant)|\begg (yolks?|whites?)\b/i],
  ['milk', 'Milk', 'dairy', /\bmilk\b(?! (powder|chocolate))(?<!(coconut|almond|soy|oat|condensed|evaporated|butter) milk)|\bbuttermilk\b/i],
  ['butter', 'Butter or ghee', 'dairy', /\b(butter|ghee|margarine)\b(?<!(peanut|almond|cashew|nut|apple|cocoa|shea) butter)/i],
  ['cheese', 'Cheese', 'dairy', /\b(cheese|cheddar|mozzarella|parmesan|feta|paneer|halloumi|ricotta|gouda|swiss|monterey jack|pecorino|gruy[eè]re|brie|camembert|mascarpone|cottage cheese|queso)\b/i],
  ['yogurt', 'Yoghurt', 'dairy', /\b(yogh?urt|curd|labneh|dahi|kefir)\b/i],
  ['cream', 'Cream', 'dairy', /\b(cream|cr[eè]me fra[iî]che|sour cream|half and half|half-and-half)\b(?! (of tartar|cheese|crackers?))(?<!(ice|coconut|whipped topping) cream)/i],
  ['rice', 'Rice', 'grain', /\brice\b(?! (flour|vinegar|paper|wine|noodles?|cakes?))|\bbasmati\b/i],
  ['pasta', 'Pasta or noodles', 'grain', /\b(pasta|spaghetti|macaroni|penne|fusilli|linguine|fettuccine|lasagn[ae]|noodles?|vermicelli|orzo|rigatoni|farfalle|ramen|udon|soba)\b/i],
  ['bread', 'Bread', 'grain', /\b(bread|baguette|toast|rolls?|buns?|pita|pitta|naan|bread ?crumbs|croutons?|brioche|bagels?|english muffins?)\b(?! (flour|machine))/i],
  ['flour', 'Flour', 'grain', /\b(flour|maida|atta)\b(?<!(rice|chickpea|gram|corn|potato|almond|coconut|tapioca|cassava) flour)/i],
  ['oats', 'Oats', 'grain', /\b(oats|oatmeal|porridge oats|rolled oats)\b/i],
  ['tortilla', 'Tortillas or wraps', 'grain', /\b(tortillas?|wraps?|chapatis?|rotis?|lavash)\b/i],
  ['couscous', 'Couscous, bulgur or quinoa', 'grain', /\b(couscous|bulgh?ur|quinoa|freekeh|barley)\b/i],
  ['semolina', 'Semolina or cornmeal', 'grain', /\b(semolina|cornmeal|polenta|grits|suji|sooji|rava|garri|gari|fufu)\b/i],
  ['chickpeas', 'Chickpeas', 'pulse', /\b(chick ?peas?|garbanzos?|chana)\b(?! (flour))/i],
  ['lentils', 'Lentils or dal', 'pulse', /\b(lentils?|dal|dhal|daal|masoor|moong|mung|urad|toor|split peas)\b/i],
  ['beans', 'Beans (tin or dried)', 'pulse', /\b(kidney|black|pinto|cannellini|white|navy|borlotti|butter|lima|fava|broad|haricot|baked|refried|black-eyed|black eyed|adzuki|red) beans?\b|\bbeans\b(?<!(green|string|french|runner|vanilla|coffee|jelly|cocoa) beans)/i],
  ['tofu', 'Tofu', 'pulse', /\b(tofu|tempeh)\b/i],
  ['peanut', 'Peanuts or peanut butter', 'nut', /\bpeanuts?\b|\bpeanut butter\b|\bgroundnuts?\b/i],
  ['nuts', 'Nuts (almonds, cashews, walnuts…)', 'nut', /\b(almonds?|cashews?|walnuts?|pecans?|hazelnuts?|pistachios?|pine nuts?|macadamias?|brazil nuts?|mixed nuts)\b(?! (extract|milk))/i],
  ['seeds', 'Seeds or tahini', 'nut', /\b(sesame seeds?|tahini|sunflower seeds?|pumpkin seeds?|chia|flax ?seeds?|linseeds?|pepitas)\b/i],
];
const GROUPS = [['veg', 'Vegetables'], ['fruit', 'Fruit'], ['meat', 'Meat and chicken'], ['fish', 'Fish'], ['dairy', 'Eggs and dairy'], ['grain', 'Rice, pasta and bread'], ['pulse', 'Beans and lentils'], ['nut', 'Nuts and seeds']];
const OPTIONAL = /\b(optional|to taste|to serve|for serving|for garnish|garnish|if desired|or more|as needed)\b/i;

/* ---------------- Equipment ---------------- */
const EQUIP = [
  ['stove', 'Stove', /\b(boil|simmer|fry|fried|frying|saut[eé]|stir[- ]fry|skillet|saucepan|frying pan|wok|pot\b|stove|stovetop|hob|steam|poach|bring to (a|the) boil|heat (the )?(oil|butter|ghee|pan|milk|water)|melt (the )?butter|griddle|toast (the )?(spices|seeds|nuts))/i],
  ['oven', 'Oven', /\b(oven|bake[ds]?|baking (dish|tray|sheet|pan)|roast(ed|ing)?|broil(er)?|preheat)\b/i],
  ['microwave', 'Microwave', /\bmicrowave/i],
  ['blender', 'Blender', /\b(blender|liquidi[sz]er|smoothie|blend (until|on|in a)|stick blender|immersion blender|pur[eé]e (it |the mixture )?in a)\b/i],
  ['processor', 'Food processor', /\bfood processor\b/i],
  ['mixer', 'Electric mixer', /\b(stand mixer|electric mixer|hand mixer|electric beaters?|mixer)\b/i],
  ['grill', 'Grill or barbecue', /\b(grill(ed|ing)?|barbecue|bbq|charcoal|braai)\b/i],
  ['slowcooker', 'Slow cooker', /\b(slow cooker|crock ?pot)\b/i],
  ['pressure', 'Pressure cooker', /\b(pressure cooker|instant pot)\b/i],
  ['airfryer', 'Air fryer', /\bair ?fryer\b/i],
  ['waffle', 'Waffle maker', /\bwaffle (iron|maker)\b/i],
];

/* ---------------- Meals and cuisines ---------------- */
const MEALS = ['breakfast', 'lunch', 'dinner', 'snack', 'dessert', 'drink', 'side'];
const BREAKFAST = /\b(breakfast|pancakes?|cr[eê]pes?|omelett?es?|porridge|oatmeal|overnight oats|granola|muesli|waffles?|french toast|scrambled|frittata|shakshou?ka|muffins?|smoothies?|eggs benedict|huevos|fried eggs?|boiled eggs?|poached eggs?|paratha|puri|halwa|ful medames|foul|congee|idli|dosa|upma|poha|uttapam|chilla|cheela|menemen|kaya|akara|bagels?|scones?|crumpets?|hash browns?|breakfast burrito|egg muffins?|yogurt parfait|chia pudding|toast)\b/i;
const CAT_MEAL = [
  [/^(Breakfast recipes|Recipes for pancakes|Recipes for omelettes|Recipes for porridge|Recipes for smoothies|Recipes for muffins|Recipes for waffles|Recipes for French toast|Recipes for granola)$/i, 'breakfast'],
  [/^(Recipes for sandwiches|Recipes for salad|Recipes for soup|Soup recipes|Recipes for hamburgers|Recipes for pizza|Recipes for wraps|Recipes for fried rice|Lunch recipes)$/i, 'lunch'],
  [/^(Main course recipes|Recipes for curry|Recipes for stew|Recipes for casserole|Recipes for chili|Recipes for pot pie|Recipes for pasta|Recipes for pasta sauce|Dal recipes|Recipes for swallows|Dinner recipes|Stir fry recipes|Recipes for biryani|Roasted recipes)$/i, 'dinner'],
  [/^(Snack recipes|Appetizer recipes|Recipes for fritters|Recipes for dip|Dumpling recipes|Recipes for snacks)$/i, 'snack'],
  [/^(Recipes for dessert|Dessert recipes|Recipes for cake|Recipes for cookies|Recipes for pastries|Recipes for pudding|Recipes for confections|Recipes for pies and tarts|Recipes for custard|Recipes for brownies|Recipes for bars|Recipes for caramel|Recipes for meringue|Recipes for frosting and icing|Recipes for ice cream|Recipes for candy)$/i, 'dessert'],
  [/^(Recipes for beverages|Recipes for smoothies|Recipes for tea and tisanes|Recipes for soda pop|Recipes for juice|Recipes for coffee drinks|Recipes for milkshakes)$/i, 'drink'],
  [/^(Side dish recipes|Recipes for sauces and condiments|Recipes for spice mixes|Recipes for chutney|Recipes for salad dressing|Recipes for stuffing and dressing|Recipes for bread|Recipes for flatbread|Recipes for dough|Marinade recipes|Recipes for pickles|Recipes for relish|Recipes for cornbread|Recipes for rice)$/i, 'side'],
];
const CUISINES = [
  ['South Asian', /^(Indian|South Indian|North Indian|Pakistani|Sindhi|Punjabi|Bengali|Bangladeshi|Sri Lankan|Nepali|Nepalese|Gujarati|Hyderabadi|Kashmiri|Goan|Kerala|Tamil|Mughlai|Rajasthani|Maharashtrian|South Asian|Afghan|Afghani)$/i],
  ['Middle Eastern', /^(Middle Eastern|Lebanese|Syrian|Palestinian|Israeli|Jordanian|Iraqi|Saudi|Saudi Arabian|Emirati|Yemeni|Persian|Iranian|Arab|Arabic|Kuwaiti|Omani|Qatari|Bahraini|Levantine|Kurdish|Armenian|Azerbaijani)$/i],
  ['Turkish', /^(Turkish|Ottoman)$/i],
  ['North African', /^(Moroccan|Algerian|Tunisian|Egyptian|Libyan|North African|Sudanese)$/i],
  ['African', /^(African|West African|East African|Nigerian|National Nigerian|Hausa|Yoruba|Igbo|Ethiopian|Eritrean|Somali|Kenyan|Ghanaian|Liberian|Gambian|Rwandan|Zambian|Senegalese|South African|Tanzanian|Ugandan|Cameroonian|Congolese|Malian|Sierra Leonean|Ivorian|Zimbabwean|Malawian|Mozambican|Burundian|Botswanan|Namibian|Angolan)$/i],
  ['Chinese', /^(Chinese|Cantonese|Sichuan|Szechuan|Hunan|Taiwanese|Hong Kong|Shanghai|Uyghur)$/i],
  ['Japanese', /^Japanese$/i],
  ['Korean', /^Korean$/i],
  ['Southeast Asian', /^(Thai|Vietnamese|Indonesian|Malaysian|Malay|Filipino|Singaporean|Burmese|Cambodian|Laotian|Bruneian|Southeast Asian)$/i],
  ['Italian', /^(Italian|Sicilian|Neapolitan|Tuscan)$/i],
  ['French', /^(French|Provençal|Breton|Alsatian)$/i],
  ['Greek and Mediterranean', /^(Greek|Mediterranean|Cypriot|Maltese)$/i],
  ['Spanish and Portuguese', /^(Spanish|Portuguese|Catalan|Basque)$/i],
  ['British and Irish', /^(English|British|Scottish|Welsh|Irish|Cornish)$/i],
  ['European', /^(German|Austrian|Swiss|Dutch|Belgian|Danish|Swedish|Norwegian|Finnish|Icelandic|Scandinavian|Polish|Russian|Ukrainian|Hungarian|Czech|Slovak|Albanian|Bosnian|Serbian|Croatian|Slovenian|Romanian|Bulgarian|Macedonian|Georgian|Lithuanian|Latvian|Estonian|Belarusian|Jewish|Ashkenazi|European|Eastern European|Balkan)$/i],
  ['American', /^(United States|American|Southern U\.S\.|Texas|Southwestern|Californian|Louisiana|Cajun|Creole|Midwestern U\.S\.|New England|Hawaiian|Native American|Canadian|Pennsylvania Dutch|Soul food|Appalachian)$/i],
  ['Mexican and Latin American', /^(Mexican|Tex-Mex|Brazilian|Peruvian|Argentinian|Argentine|Colombian|Chilean|Venezuelan|Ecuadorian|Bolivian|Uruguayan|Paraguayan|Salvadoran|Guatemalan|Honduran|Nicaraguan|Costa Rican|Panamanian|Latin American|South American|Central American)$/i],
  ['Caribbean', /^(Caribbean|Jamaican|Trinidadian|Haitian|Puerto Rican|Cuban|Dominican|Barbadian|Bahamian|Guyanese)$/i],
  ['Australian', /^(Australian|New Zealand)$/i],
];

/* ---------------- Time ---------------- */
function minutesIn(s) {
  let total = 0;
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(?:[-–to]+\s*(\d+(?:\.\d+)?)\s*)?(hours?|hrs?|h\b|minutes?|mins?)\b/gi)) {
    const v = Number(m[2] ?? m[1]); total += /^h/i.test(m[3]) ? v * 60 : v;
  }
  return total;
}
function recipeTime(summaryTime, steps, ingCount) {
  if (summaryTime) { const t = minutesIn(summaryTime); if (t > 0) return { t: Math.round(t), est: false }; }
  const inSteps = steps.reduce((a, s) => a + Math.min(minutesIn(s), 24 * 60), 0);
  const prep = Math.min(30, 5 + ingCount * 1.5);
  const t = Math.round((inSteps + prep) / 5) * 5;
  return { t: Math.max(5, t), est: true };
}

/* ---------------- Build ---------------- */
const skipped = { haram: {}, noIngredients: 0, noSteps: 0, notRecipe: 0 };
const recipes = [];
for (const page of raw) {
  if (!page.text || /^Cookbook:(Policy|Recipe template|Template)/i.test(page.title)) { skipped.notRecipe++; continue; }
  if (/#REDIRECT/i.test(page.text)) { skipped.notRecipe++; continue; }
  const cats = [...page.text.matchAll(/\[\[Category:([^\]|]+)/g)].map((m) => m[1].trim().replace(/_/g, ' '));
  const summary = page.text.match(/\{\{\s*Recipe summary([\s\S]*?)\}\}/i)?.[1] ?? '';
  const field = (n) => clean(summary.match(new RegExp(`\\|\\s*${n}\\s*=\\s*([^|\\n]*)`, 'i'))?.[1] ?? '');
  const sec = sections(page.text);
  const ingKey = Object.keys(sec).find((k) => /^ingredients?$/.test(k)) ?? Object.keys(sec).find((k) => /ingredient/.test(k));
  const procKey = Object.keys(sec).find((k) => /^(procedure|procedures|method|directions|instructions|preparation)$/.test(k)) ?? Object.keys(sec).find((k) => /procedure|method|direction|instruction/.test(k));
  const ingredients = ingKey ? listItems(sec[ingKey]) : [];
  let steps = procKey ? listItems(sec[procKey]) : [];
  // Some recipes split the procedure into level-2 sections ("Dough", "Filling"...). Use those when the main one is empty.
  if (!steps.length) {
    for (const [k, v] of Object.entries(sec)) if (!/ingredient|equipment|note|tip|variation|reference|see also|external|warning|conversion|nutrition|_intro/.test(k)) { const it = listItems(v); if (it.length) steps.push('# ' + k[0].toUpperCase() + k.slice(1), ...it); }
  }
  const realIng = ingredients.filter((x) => !x.startsWith('# '));
  const realSteps = steps.filter((x) => !x.startsWith('# '));
  if (realIng.length < 2) { skipped.noIngredients++; continue; }
  if (realSteps.length < 1) { skipped.noSteps++; continue; }
  if (cats.some((c) => /^Recipes for alcoholic beverages$/i.test(c))) { skipped.haram.alcohol = (skipped.haram.alcohol ?? 0) + 1; continue; }

  let title = page.title.replace(/^Cookbook:/, '').replace(/\s+\((?:recipe|dish|food)\)$/i, '').replace(/\s+[IV]+$/, '').trim();
  const made = makeHalal(title, ingredients, steps);
  const check = halalCheck([title, ...made.ing, ...made.steps].join(' \n '));
  const catBad = cats.find((c) => CATEGORY_HARAM.test(c));
  if (!check.ok || catBad) { const why = check.ok ? 'category' : check.why; skipped.haram[why] = (skipped.haram[why] ?? 0) + 1; continue; }

  const equipKey = Object.keys(sec).find((k) => /equipment/.test(k));
  const equipment = equipKey ? listItems(sec[equipKey]).filter((x) => !x.startsWith('# ')) : [];
  const allText = [...realSteps, ...equipment].join(' \n ');
  let equipMask = 0; EQUIP.forEach(([, , re], i) => { if (re.test(allText)) equipMask |= 1 << i; });
  if (/\bdeep[- ]?(fry|fried|frying|fat)\b/i.test(allText)) equipMask |= 1;   // a pot of oil on the stove

  // Foods: each needed ingredient line maps to one item (first match). Optional lines are not required.
  const items = new Set(); const optional = new Set();
  let optionalGroup = false;   // "# Optional flavorings", "# Suggested toppings", "# To serve": everything under it is optional
  for (const line of made.ing) {
    if (line.startsWith('# ')) { optionalGroup = /optional|topping|to serve|serving|garnish|suggest|accompani|extras?|variation/i.test(line); continue; }
    const f = FOODS.findIndex(([, , , re]) => re.test(line));
    if (f < 0) continue;
    (optionalGroup || OPTIONAL.test(line) ? optional : items).add(f);
  }

  // Meals
  const meals = new Set();
  for (const c of cats) for (const [re, m] of CAT_MEAL) if (re.test(c)) meals.add(m);
  if (BREAKFAST.test(title)) meals.add('breakfast');
  if (/\b(sandwich|salad|soup|wrap|burger|pizza|toastie|panini|quesadilla|taco)\b/i.test(title)) meals.add('lunch');
  if (/\b(curry|stew|biryani|pilaf|pilau|pulao|casserole|roast|kebab|kofta|tagine|korma|masala|karahi|nihari|haleem|qorma|bake|lasagn|risotto|paella)\b/i.test(title)) meals.add('dinner');
  const time = recipeTime(field('Time'), realSteps, realIng.length);
  if (meals.has('dinner') && time.t <= 30) meals.add('lunch');
  if (!meals.size) {
    if (/\b(cake|cookie|biscuit|brownie|pie|tart|pudding|ice cream|sorbet|fudge|candy|toffee|halwa|kheer|sweet)\b/i.test(title)) meals.add('dessert');
    else if (/\b(tea|coffee|lassi|juice|shake|lemonade|drink|smoothie|chai|cordial|soda)\b/i.test(title)) meals.add('drink');
    else if (/\b(sauce|dressing|chutney|relish|dip|salsa|spice|seasoning|marinade|bread|naan|roti|stock|broth|pickle|jam|butter)\b/i.test(title)) meals.add('side');
    else if (items.has(FOODS.findIndex((f) => f[0] === 'chicken')) || MEAT.test(realIng.join(' '))) meals.add('dinner');
    else meals.add('snack');
  }
  let mealMask = 0; MEALS.forEach((m, i) => { if (meals.has(m)) mealMask |= 1 << i; });

  // Cuisine: from "<X> recipes" categories or the summary's Cuisine/Origin field
  const demonyms = [...cats.map((c) => c.match(/^(.+?) recipes$/)?.[1]).filter(Boolean), field('Cuisine'), field('Origin')].filter(Boolean);
  let cuisine = -1;
  for (const d of demonyms) { const i = CUISINES.findIndex(([, re]) => re.test(d.trim())); if (i >= 0) { cuisine = i; break; } }

  const difficulty = Number(field('Difficulty')) || 0;
  const servings = field('Servings') || field('Yield');
  const meat = MEAT.test([title, ...realIng].join(' '));
  const ing = made.ing.map((x) => x.replace(/\bvanilla (extract|essence)\b/i, 'vanilla $1 (or vanilla powder)'));
  recipes.push({ title, url: page.url, cats, ing, steps: made.steps, notes: made.notes, equipment, equipMask, items: [...items], optional: [...optional], mealMask, cuisine, time, difficulty, servings, meat, halalCat: cats.includes('Halal recipes') });
}

// Duplicate titles (Wikibooks has "Shakshuka" and "Shakshuka II"): keep both, number the later ones.
const seen = {};
for (const r of recipes) { const k = r.title.toLowerCase(); seen[k] = (seen[k] ?? 0) + 1; if (seen[k] > 1) r.title = `${r.title} (${seen[k]})`; }
recipes.sort((a, b) => a.title.localeCompare(b.title));

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
// index row: [id, title, meals bitmask, cuisine (-1 none), minutes, estimated (0/1), difficulty, equipment bitmask, food items, optional items, meat (0/1)]
const index = recipes.map((r, i) => [i, r.title, r.mealMask, r.cuisine, r.time.t, r.time.est ? 1 : 0, r.difficulty, r.equipMask, r.items, r.optional, r.meat ? 1 : 0]);
const meta = {
  source: 'Wikibooks Cookbook', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', sourceUrl: 'https://en.wikibooks.org/wiki/Cookbook:Table_of_Contents',
  built: new Date().toISOString().slice(0, 10), count: recipes.length, shards: SHARDS,
  meals: MEALS, cuisines: CUISINES.map((c) => c[0]), equipment: EQUIP.map(([k, l]) => [k, l]),
  foods: FOODS.map(([k, l, g]) => [k, l, g]), groups: GROUPS,
};
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify({ meta, rows: index }));
const shards = Array.from({ length: SHARDS }, () => ({}));
recipes.forEach((r, i) => {
  shards[i % SHARDS][i] = { u: r.url.replace('https://en.wikibooks.org/wiki/', ''), s: r.servings || undefined, i: r.ing, e: r.equipment.length ? r.equipment : undefined, p: r.steps, h: r.notes.length ? r.notes : undefined };
});
shards.forEach((s, n) => fs.writeFileSync(path.join(outDir, `${String(n).padStart(2, '0')}.json`), JSON.stringify(s)));

const count = (bit) => recipes.filter((r) => r.mealMask & (1 << bit)).length;
console.log(`Kept ${recipes.length} halal recipes of ${raw.length} pages.`);
console.log('Left out:', JSON.stringify(skipped));
console.log('By meal:', MEALS.map((m, i) => `${m} ${count(i)}`).join(', '));
console.log('By cuisine:', CUISINES.map(([c], i) => `${c} ${recipes.filter((r) => r.cuisine === i).length}`).join(', '), `none ${recipes.filter((r) => r.cuisine < 0).length}`);
console.log('Made halal with a swap:', recipes.filter((r) => r.notes.length).length);
console.log('With equipment section:', recipes.filter((r) => r.equipment.length).length, 'Estimated time:', recipes.filter((r) => r.time.est).length);
const size = fs.readdirSync(outDir).reduce((a, f) => a + fs.statSync(path.join(outDir, f)).size, 0);
console.log(`Written to ${outDir}: ${(size / 1e6).toFixed(2)} MB`);
