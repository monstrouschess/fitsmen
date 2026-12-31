// Plate photos and AI recipe ideas, through the coach server function (the AI key stays on the server).
import { supabase } from './supabase';
import { AiCallError, callAi } from './aiCall';

export type Level = 'none' | 'a little' | 'some' | 'plenty' | null;
export type Recipe = { title: string; minutes: number | null; ingredients: string[]; steps: string[] };
export type Verdict = 'healthy' | 'less_healthy' | null;
/** maybe: other dishes it could be, to tap when the name is wrong. */
export type PlateFood = { name: string; portion: string | null; kcal?: number; protein?: number; maybe?: string[] };
export type Plate = { verdict: Verdict; why: string | null; foods: PlateFood[]; groups: { protein: Level; carbs: Level; vegFruit: Level; fats: Level }; notes: string[]; ideas: string[]; recipes: Recipe[]; confidence: 'low' | 'medium' | 'high' };
export class PlateError extends Error { constructor(public kind: 'not_configured' | 'signed_out' | 'offline' | 'busy' | 'bad_photo' | 'server', message: string) { super(message); } }

async function invoke(body: Record<string, unknown>, signedIn: boolean) {
  if (!supabase) throw new PlateError('not_configured', 'Plate scanning uses the AI coach, which needs the app connected to its server (see the README).');
  if (!signedIn) throw new PlateError('signed_out', 'Plate scanning uses the AI coach, so it needs an account. Log in from Profile.');
  try { return await callAi(body); }
  catch (e) {
    const { code, message } = e instanceof AiCallError ? e.fail : { code: 'server', message: '' };
    if (code === 'not_configured') throw new PlateError('not_configured', 'The server has no AI key yet, so plate scanning is off (see the README).');
    if (code === 'not_signed_in') throw new PlateError('signed_out', 'Please log in again.');
    if (code === 'rate_limit') throw new PlateError('busy', message || 'Too many requests. Try again in a few minutes.');
    if (code === 'bad_request' || code === 'not_food') throw new PlateError('bad_photo', message || 'That photo could not be read. Try another one.');
    if (code === 'offline') throw new PlateError('offline', 'No internet. The AI needs it to look at a photo. Barcodes and typing your food work without it.');
    throw new PlateError('server', code === 'provider_error' || code === 'timeout' || code === 'network' ? 'Google\'s AI is overloaded right now, so it is not your photo or your internet. Your photo is kept: try again in a minute, or type it.' : 'The AI did not answer. Your photo is kept, so try again in a moment.');
  }
}

/** hint: what the person says it is ("seera"), when the first guess was wrong. */
export async function scanPlate(base64: string, mediaType: 'image/jpeg' | 'image/png', halal: boolean, signedIn: boolean, hint = ''): Promise<Plate> {
  const d = await invoke({ action: 'plate', image: base64, mediaType, halal, ...(hint.trim() ? { hint: hint.trim().slice(0, 80) } : {}) }, signedIn);
  if (!d?.plate) throw new PlateError('server', 'The reply could not be read. Try again.');
  return d.plate;
}
export async function recipeIdeas(ingredients: string, halal: boolean, signedIn: boolean): Promise<Recipe[]> {
  const d = await invoke({ action: 'recipes', ingredients: ingredients.slice(0, 300), halal }, signedIn);
  if (!Array.isArray(d?.recipes)) throw new PlateError('server', 'The reply could not be read. Try again.');
  return d.recipes;
}

/** Takes or picks a photo, shrinks it to about 1280 px (enough to see grain, garnish and labels) and returns base64 JPEG. Null if the user cancelled. */
export async function capturePlate(source: 'camera' | 'library'): Promise<{ base64: string; uri: string } | null> {
  const IP = require('expo-image-picker');
  const IM = require('expo-image-manipulator');
  const perm = source === 'camera' ? await IP.requestCameraPermissionsAsync() : await IP.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new PlateError('bad_photo', source === 'camera' ? 'Camera permission is off. You can allow it in phone settings, or choose a photo instead.' : 'Photo access is off. You can allow it in phone settings.');
  const res = source === 'camera' ? await IP.launchCameraAsync({ quality: 0.8, mediaTypes: ['images'] }) : await IP.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ['images'] });
  if (res.canceled || !res.assets?.[0]) return null;
  const small = await IM.manipulateAsync(res.assets[0].uri, [{ resize: { width: 1280 } }], { compress: 0.72, format: IM.SaveFormat.JPEG, base64: true });
  if (!small.base64) throw new PlateError('bad_photo', 'That photo could not be read. Try another one.');
  return { base64: small.base64, uri: small.uri };
}
/** AI estimate for a typed food the app's own list does not know ("2 bowls of nihari"). */
export async function estimateFood(food: string, amount: number, unit: string, signedIn: boolean): Promise<{ kcal: number; protein?: number; grams?: number; food?: string }> {
  const d = await invoke({ action: 'estimate', food: food.slice(0, 60), amount, unit }, signedIn);
  if (!d?.estimate) throw new PlateError('server', 'The reply could not be read. Try again.');
  return d.estimate;
}

/** New numbers for one food on the plate after its name was corrected: the same portion, the right food. */
export async function renameFood(f: PlateFood, name: string, signedIn: boolean): Promise<PlateFood> {
  const e = await estimateFood(`${name.slice(0, 40)}, ${(f.portion ?? 'one serving').slice(0, 40)}`, 1, 'portion', signedIn);
  return { name, portion: f.portion, kcal: e.kcal, ...(e.protein !== undefined ? { protein: e.protein } : {}) };
}
