// Plate photos and AI recipe ideas, through the coach server function (the AI key stays on the server).
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type Level = 'none' | 'a little' | 'some' | 'plenty' | null;
export type Recipe = { title: string; minutes: number | null; ingredients: string[]; steps: string[] };
export type Verdict = 'healthy' | 'less_healthy' | null;
export type Plate = { verdict: Verdict; why: string | null; foods: { name: string; portion: string | null; kcal?: number; protein?: number }[]; groups: { protein: Level; carbs: Level; vegFruit: Level; fats: Level }; notes: string[]; ideas: string[]; recipes: Recipe[]; confidence: 'low' | 'medium' | 'high' };
export class PlateError extends Error { constructor(public kind: 'not_configured' | 'signed_out' | 'offline' | 'busy' | 'bad_photo' | 'server', message: string) { super(message); } }

const TIMEOUT = 40000;
async function invoke(body: Record<string, unknown>, signedIn: boolean) {
  if (!supabase) throw new PlateError('not_configured', 'Plate scanning uses the AI coach, which needs the app connected to its server (see the README).');
  if (!signedIn) throw new PlateError('signed_out', 'Plate scanning uses the AI coach, so it needs an account. Log in from Profile.');
  let r: { data: any; error: any };
  try { r = await Promise.race([supabase.functions.invoke('coach', { body }), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), TIMEOUT))]); }
  catch { throw new PlateError('offline', 'Could not reach the server. Check your connection and try again.'); }
  if (r.error) {
    let code = '', msg = '';
    if (r.error instanceof FunctionsHttpError) { try { const j = await r.error.context.json(); code = j.error; msg = j.message; } catch {} }
    if (code === 'not_configured') throw new PlateError('not_configured', 'The server has no AI key yet, so plate scanning is off (see the README).');
    if (code === 'not_signed_in') throw new PlateError('signed_out', 'Please log in again.');
    if (code === 'rate_limit') throw new PlateError('busy', msg || 'Too many requests. Try again in a few minutes.');
    if (code === 'bad_request') throw new PlateError('bad_photo', msg || 'That photo could not be read. Try another one.');
    throw new PlateError(r.error.name === 'FunctionsFetchError' ? 'offline' : 'server', msg || 'The AI service is unavailable right now.');
  }
  return r.data;
}

export async function scanPlate(base64: string, mediaType: 'image/jpeg' | 'image/png', halal: boolean, signedIn: boolean): Promise<Plate> {
  const d = await invoke({ action: 'plate', image: base64, mediaType, halal }, signedIn);
  if (!d?.plate) throw new PlateError('server', 'The reply could not be read. Try again.');
  return d.plate;
}
export async function recipeIdeas(ingredients: string, halal: boolean, signedIn: boolean): Promise<Recipe[]> {
  const d = await invoke({ action: 'recipes', ingredients: ingredients.slice(0, 300), halal }, signedIn);
  if (!Array.isArray(d?.recipes)) throw new PlateError('server', 'The reply could not be read. Try again.');
  return d.recipes;
}

/** Takes or picks a photo, shrinks it to about 1024 px and returns base64 JPEG. Null if the user cancelled. */
export async function capturePlate(source: 'camera' | 'library'): Promise<{ base64: string; uri: string } | null> {
  const IP = require('expo-image-picker');
  const IM = require('expo-image-manipulator');
  const perm = source === 'camera' ? await IP.requestCameraPermissionsAsync() : await IP.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new PlateError('bad_photo', source === 'camera' ? 'Camera permission is off. You can allow it in phone settings, or choose a photo instead.' : 'Photo access is off. You can allow it in phone settings.');
  const res = source === 'camera' ? await IP.launchCameraAsync({ quality: 0.8, mediaTypes: ['images'] }) : await IP.launchImageLibraryAsync({ quality: 0.8, mediaTypes: ['images'] });
  if (res.canceled || !res.assets?.[0]) return null;
  const small = await IM.manipulateAsync(res.assets[0].uri, [{ resize: { width: 1024 } }], { compress: 0.6, format: IM.SaveFormat.JPEG, base64: true });
  if (!small.base64) throw new PlateError('bad_photo', 'That photo could not be read. Try another one.');
  return { base64: small.base64, uri: small.uri };
}
/** AI estimate for a typed food the app's own list does not know ("2 bowls of nihari"). */
export async function estimateFood(food: string, amount: number, unit: string, signedIn: boolean): Promise<{ kcal: number; protein?: number; grams?: number; food?: string }> {
  const d = await invoke({ action: 'estimate', food: food.slice(0, 60), amount, unit }, signedIn);
  if (!d?.estimate) throw new PlateError('server', 'The reply could not be read. Try again.');
  return d.estimate;
}
