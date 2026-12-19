// Thin wrapper over the phone's own text-to-speech (expo-speech). Free, offline-capable, no external service.
import { VoiceSettings, speakable, speechOptions } from './voice';
let S: any = null; try { S = require('expo-speech'); } catch { S = null; }
export const speechAvailable = () => !!S;
export async function listVoices(): Promise<{ identifier: string; name: string; language: string }[]> { try { return (await S?.getAvailableVoicesAsync()) ?? []; } catch { return []; } }
export function stopSpeaking() { try { S?.stop(); } catch { /* nothing to stop */ } }
/** Speaks one thing at a time (anything already playing is stopped first). Returns false when it could not start. */
export function speak(text: string, v: VoiceSettings, personality: number, onDone?: () => void): boolean {
  const t = speakable(text); if (!S || !t) return false;
  try { S.stop(); S.speak(t, { ...speechOptions(v, personality), onDone, onStopped: onDone, onError: onDone }); return true; } catch { return false; }
}
