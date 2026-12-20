import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient as SvgGradient, Stop, Rect, Circle, Path, G } from 'react-native-svg';

/**
 * The FITSMEN coach: an original robot character (so it fits everyone, whatever they look like).
 * Eyes blink on their own; the mouth light pulses while the coach is speaking. Each personality has its own face.
 *   0 Calm: soft, half-closed happy eyes   1 Energetic: big bright eyes, raised brows
 *   2 Direct: focused narrow eyes, level brows   3 Friendly: round eyes, wide smile
 */
export default function CoachAvatar({ size = 64, personality = 0, speaking = false, cheer = false }: { size?: number; personality?: number; speaking?: boolean; cheer?: boolean }) {
  const [blink, setBlink] = useState(false);
  const [mouth, setMouth] = useState(0);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const loop = () => { t = setTimeout(() => { setBlink(true); setTimeout(() => setBlink(false), 130); loop(); }, 2600 + Math.random() * 2200); };
    loop();
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!speaking) { setMouth(0); return; }
    const i = setInterval(() => setMouth((m) => (m + 1) % 4), 110);
    return () => clearInterval(i);
  }, [speaking]);

  const p = ((personality % 4) + 4) % 4;
  const happy = cheer || p === 0;
  const eyeH = blink ? 1.5 : p === 2 ? 5 : p === 1 ? 11 : 9;
  const eyeW = p === 1 ? 11 : 10;
  const brows = p === 1 ? 'M30 33 L41 30 M59 30 L70 33' : p === 2 ? 'M30 33 L42 34 M58 34 L70 33' : 'M31 33 Q36 31 41 33 M59 33 Q64 31 69 33';
  const mouthW = speaking ? [14, 20, 10, 18][mouth] : p === 3 || cheer ? 22 : p === 2 ? 14 : 18;
  const mouthH = speaking ? [5, 8, 4, 7][mouth] : 3.5;

  return (
    <View style={{ width: size, height: size }} accessibilityLabel={speaking ? 'Coach speaking' : 'Coach'}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <SvgGradient id="head" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#2A2A36" /><Stop offset="1" stopColor="#101017" /></SvgGradient>
          <SvgGradient id="visor" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#5B3DF5" /><Stop offset="1" stopColor="#EC4899" /></SvgGradient>
          <SvgGradient id="glow" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#B58CFF" stopOpacity="0.55" /><Stop offset="1" stopColor="#B58CFF" stopOpacity="0" /></SvgGradient>
        </Defs>
        {/* glow + shoulders */}
        <Circle cx="50" cy="54" r="46" fill="url(#glow)" />
        <Path d="M18 100 Q20 80 50 80 Q80 80 82 100 Z" fill="#17171F" />
        <Path d="M40 80 L50 90 L60 80" stroke="#5B3DF5" strokeWidth="3" fill="none" strokeLinecap="round" />
        {/* antenna */}
        <Path d="M50 14 L50 6" stroke="#3A3A48" strokeWidth="3" strokeLinecap="round" />
        <Circle cx="50" cy="5" r="3.5" fill={speaking ? '#EC4899' : '#B58CFF'} />
        {/* head */}
        <Rect x="18" y="14" width="64" height="62" rx="22" fill="url(#head)" />
        <Rect x="18" y="22" width="64" height="5" fill="#5B3DF5" opacity="0.9" />
        {/* ears */}
        <Rect x="12" y="38" width="8" height="18" rx="4" fill="#23232E" />
        <Rect x="80" y="38" width="8" height="18" rx="4" fill="#23232E" />
        {/* visor */}
        <Rect x="24" y="32" width="52" height="26" rx="13" fill="url(#visor)" />
        <Rect x="27" y="34" width="46" height="9" rx="4.5" fill="#FFFFFF" opacity="0.14" />
        {/* brows */}
        <Path d={brows} stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity="0.85" />
        {/* eyes */}
        <G>
          {happy && !blink ? (
            <>
              <Path d="M33 47 Q38 40 43 47" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" fill="none" />
              <Path d="M57 47 Q62 40 67 47" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" fill="none" />
            </>
          ) : (
            <>
              <Rect x={38 - eyeW / 2} y={45 - eyeH / 2} width={eyeW} height={eyeH} rx={Math.min(eyeW, eyeH) / 2} fill="#FFFFFF" />
              <Rect x={62 - eyeW / 2} y={45 - eyeH / 2} width={eyeW} height={eyeH} rx={Math.min(eyeW, eyeH) / 2} fill="#FFFFFF" />
              {p === 1 && !blink && <><Circle cx="40.5" cy="42" r="1.6" fill="#5B3DF5" /><Circle cx="64.5" cy="42" r="1.6" fill="#5B3DF5" /></>}
            </>
          )}
        </G>
        {/* mouth light */}
        <Rect x={50 - mouthW / 2} y={66 - mouthH / 2} width={mouthW} height={mouthH} rx={mouthH / 2} fill={speaking ? '#EC4899' : '#B58CFF'} />
        {(p === 3 || cheer) && !speaking && <><Circle cx="30" cy="62" r="3" fill="#EC4899" opacity="0.35" /><Circle cx="70" cy="62" r="3" fill="#EC4899" opacity="0.35" /></>}
      </Svg>
    </View>
  );
}
