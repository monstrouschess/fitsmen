// Gets plan text from a file or a picture. Everything loads lazily, so a missing native module (for example in Expo Go)
// gives a clear message instead of crashing, and the user can always paste text or build the plan by hand.
export type Loaded = { ok: true; text: string; note?: string } | { ok: false; message: string };
const MAX = 20000;
const NEEDS_BUILD = 'This feature needs the FITSMEN development build. You can still paste your plan as text, or add it by hand.';

export async function readDocument(): Promise<Loaded> {
  let picker: any; try { picker = require('expo-document-picker'); } catch { return { ok: false, message: NEEDS_BUILD }; }
  try {
    const r = await picker.getDocumentAsync({ type: ['text/plain', 'text/csv', 'text/markdown', 'text/*'], copyToCacheDirectory: true, multiple: false });
    if (r.canceled || !r.assets?.[0]) return { ok: false, message: 'No file was chosen.' };
    const a = r.assets[0]; const mime = String(a.mimeType ?? ''); const name = String(a.name ?? '').toLowerCase();
    if (/pdf|word|officedocument|msword/.test(mime) || /\.(pdf|docx?|pages)$/.test(name)) return { ok: false, message: 'PDF and Word files cannot be read yet. Open the file, copy the text and paste it here, or take a screenshot and choose that instead.' };
    if (a.size && a.size > 500_000) return { ok: false, message: 'That file is too large for a workout plan.' };
    const text = (await (await fetch(a.uri)).text()).slice(0, MAX);
    return text.trim() ? { ok: true, text } : { ok: false, message: 'The file is empty.' };
  } catch { return { ok: false, message: 'The file could not be read.' }; }
}

export async function recognizeImage(): Promise<Loaded> {
  let picker: any, ocr: any;
  try { picker = require('expo-image-picker'); } catch { return { ok: false, message: NEEDS_BUILD }; }
  try { ocr = require('@react-native-ml-kit/text-recognition').default; if (!ocr?.recognize) throw new Error('missing'); } catch { return { ok: false, message: 'Reading text from pictures is not in this build. ' + NEEDS_BUILD }; }
  try {
    const r = await picker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: false, quality: 1 });   // Android photo picker: no permission needed
    if (r.canceled || !r.assets?.[0]) return { ok: false, message: 'No picture was chosen.' };
    const res = await ocr.recognize(r.assets[0].uri);   // on-device text recognition, the picture is never uploaded
    const text = String(res?.text ?? '').slice(0, MAX);
    return text.trim() ? { ok: true, text, note: 'Text was read from your picture on this phone. Reading photos is imperfect, so check everything on the next screen.' } : { ok: false, message: 'No text could be found in that picture. Try a clearer or closer screenshot, or paste the text.' };
  } catch { return { ok: false, message: 'The picture could not be read. Try another one, or paste the text.' }; }
}
