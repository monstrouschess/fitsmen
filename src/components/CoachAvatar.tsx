import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient as SvgGradient, RadialGradient, Stop, Circle, Ellipse, Path, G } from 'react-native-svg';

/**
 * The FITSMEN coach: an original human coach drawn as a sculpted, statue-grey bust, so it reads as a person
 * without standing for any one skin tone. Shaded like a 3D render: key light from the upper left, shadow on the
 * right, a violet rim light on the right edge. Eyes blink on their own; the mouth moves while the coach speaks.
 *   0 Calm: relaxed brows, slight smile        1 Energetic: raised brows, open eyes, big smile
 *   2 Direct: low level brows, firm mouth      3 Friendly: soft brows, warm smile
 */
const SKIN_HI = '#EDEDF1', SKIN_MID = '#B9B9C2', SKIN_LO = '#7C7C88';
const INK = '#23232B';
const RIM = '#8B6CFF';

export default function CoachAvatar({ size = 64, personality = 0, speaking = false, cheer = false }: { size?: number; personality?: number; speaking?: boolean; cheer?: boolean }) {
  const [blink, setBlink] = useState(false);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const loop = () => { t = setTimeout(() => { setBlink(true); setTimeout(() => setBlink(false), 130); loop(); }, 2600 + Math.random() * 2200); };
    loop();
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!speaking) { setFrame(0); return; }
    const i = setInterval(() => setFrame((m) => (m + 1) % 4), 120);
    return () => clearInterval(i);
  }, [speaking]);

  const p = ((personality % 4) + 4) % 4;
  // Brows (left side; the right side is mirrored).
  const brow = cheer || p === 1 ? 'M36.5 34 Q41.5 31 47 33.4' : p === 2 ? 'M36.5 35.2 L47 35.9' : p === 3 ? 'M36.5 35 Q41.5 32.8 47 34.4' : 'M36.5 35.4 Q41.5 33.6 47 35';
  // Upper eyelid curve: higher = more open.
  const lid = blink ? 40.4 : p === 2 ? 38.6 : p === 1 || cheer ? 36.6 : 37.4;
  const mirror = (d: string) => d.replace(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g, (_, x, y) => `${(100 - Number(x)).toFixed(1)} ${y}`);
  const smileBig = (cheer || p === 1 || p === 3) && !speaking;
  const talk = [[3.6, 1.3], [4.4, 2.6], [3, 1.7], [4, 2.2]][frame];

  const eye = (cx: number) => (
    <G>
      <Ellipse cx={cx} cy={40.3} rx={5.6} ry={3.2} fill="#000" opacity={0.08} />
      {blink ? (
        <Path d={`M${cx - 4.6} 40.4 Q${cx} 41.6 ${cx + 4.6} 40.4`} stroke={INK} strokeWidth={1.3} strokeLinecap="round" fill="none" />
      ) : (
        <>
          <Path d={`M${cx - 4.6} 40.6 Q${cx} ${lid} ${cx + 4.6} 40.6 Q${cx} 42.7 ${cx - 4.6} 40.6 Z`} fill="#F7F7F9" />
          <Circle cx={cx + 0.3} cy={40.3} r={1.95} fill={INK} />
          <Circle cx={cx - 0.35} cy={39.6} r={0.55} fill="#FFFFFF" />
          <Path d={`M${cx - 4.8} 40.6 Q${cx} ${lid - 0.4} ${cx + 4.8} 40.6`} stroke={INK} strokeWidth={1.1} strokeLinecap="round" fill="none" />
        </>
      )}
    </G>
  );

  return (
    <View style={{ width: size, height: size }} accessibilityLabel={speaking ? 'Coach speaking' : 'Coach'}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient id="cGlow" cx="50%" cy="48%" r="50%"><Stop offset="0" stopColor="#B9A6FF" stopOpacity="0.55" /><Stop offset="1" stopColor="#B9A6FF" stopOpacity="0" /></RadialGradient>
          <SvgGradient id="cSkin" x1="0.1" y1="0.1" x2="1" y2="0.5"><Stop offset="0" stopColor={SKIN_HI} /><Stop offset="0.5" stopColor={SKIN_MID} /><Stop offset="1" stopColor={SKIN_LO} /></SvgGradient>
          <RadialGradient id="cKey" cx="40%" cy="30%" r="45%"><Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.55" /><Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" /></RadialGradient>
          <SvgGradient id="cNeck" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor="#B4B4BD" /><Stop offset="1" stopColor="#7E7E89" /></SvgGradient>
          <SvgGradient id="cShirt" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#33333F" /><Stop offset="1" stopColor="#0E0E14" /></SvgGradient>
          <SvgGradient id="cHair" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#3A3A44" /><Stop offset="1" stopColor="#15151B" /></SvgGradient>
        </Defs>

        {/* backdrop glow; brighter while speaking */}
        <Circle cx="50" cy="50" r="48" fill="url(#cGlow)" opacity={speaking ? 1 : 0.75} />
        {speaking && <Circle cx="50" cy="50" r={44 + frame * 0.8} fill="none" stroke={RIM} strokeWidth={1.2} opacity={0.35 - frame * 0.06} />}

        {/* torso: athletic tee */}
        {/* thick neck with the jaw's shadow, drawn first so the shirt covers its base */}
        <Path d="M39 55 L38.4 74 C42 78 58 78 61.6 74 L61 55 Z" fill="url(#cNeck)" />
        <Path d="M38.8 58 C43 65.5 57 65.5 61.2 58 L61.4 64 C56 69.5 44 69.5 38.6 64 Z" fill="#000" opacity={0.28} />
        <Path d="M44 63.5 L45.5 70" stroke="#000" strokeOpacity={0.12} strokeWidth={1.2} strokeLinecap="round" />
        <Path d="M56 63.5 L54.5 70" stroke="#000" strokeOpacity={0.16} strokeWidth={1.2} strokeLinecap="round" />

        {/* torso: athletic tee over broad trapezius */}
        <Path d="M3 100 C5 86 15 77.2 29.5 73.6 C34 73.2 37.6 72 39.2 70.6 C43 75.6 57 75.6 60.8 70.6 C62.4 72 66 73.2 70.5 73.6 C85 77.2 95 86 97 100 Z" fill="url(#cShirt)" />
        <Path d="M14 84 C19 79.5 25 76.6 31 75" stroke="#FFFFFF" strokeOpacity={0.13} strokeWidth={1.4} fill="none" strokeLinecap="round" />
        <Path d="M74 75.5 C86 79.5 93.5 88 95.6 100" stroke={RIM} strokeWidth={1.6} fill="none" strokeLinecap="round" opacity={0.9} />
        {/* collar */}
        <Path d="M38.8 70.8 C43 76.8 57 76.8 61.2 70.8" stroke="#4A4A58" strokeWidth={2.2} fill="none" strokeLinecap="round" />

        {/* ears */}
        <Path d="M32.2 38 C27.6 36.5 26 41.5 27 45.6 C27.8 49.2 30.2 50.8 32.6 50 Z" fill={SKIN_MID} />
        <Path d="M30.2 41 C29 43 29.2 45.5 30.6 47.3" stroke="#000" strokeOpacity={0.2} strokeWidth={1} fill="none" />
        <Path d="M67.8 38 C72.4 36.5 74 41.5 73 45.6 C72.2 49.2 69.8 50.8 67.4 50 Z" fill={SKIN_LO} />
        <Path d="M69.8 41 C71 43 70.8 45.5 69.4 47.3" stroke="#000" strokeOpacity={0.25} strokeWidth={1} fill="none" />

        {/* head */}
        <Path d="M31.5 32 C31.5 19.5 39.5 12.5 50 12.5 C60.5 12.5 68.5 19.5 68.5 32 L68.5 42 C68.5 50 66.6 55.8 62.8 60.2 L61 62 C58 65.4 54.6 67.6 50 67.6 C45.4 67.6 42 65.4 39 62 L37.2 60.2 C33.4 55.8 31.5 50 31.5 42 Z" fill="url(#cSkin)" />
        <Path d="M31.5 32 C31.5 19.5 39.5 12.5 50 12.5 C60.5 12.5 68.5 19.5 68.5 32 L68.5 42 C68.5 50 66.6 55.8 62.8 60.2 L61 62 C58 65.4 54.6 67.6 50 67.6 C45.4 67.6 42 65.4 39 62 L37.2 60.2 C33.4 55.8 31.5 50 31.5 42 Z" fill="url(#cKey)" />
        {/* shadow side of the face and under the cheekbone */}
        <Path d="M41 60.5 C44 64.5 47 66 50 66.2" stroke="#000" strokeOpacity={0.07} strokeWidth={2} fill="none" strokeLinecap="round" />
        {/* rim light along the right edge of the face */}
        <Path d="M68.5 36 L68.5 42 C68.5 50 66.6 55.8 62.8 60.2 L61 62 C59.4 63.8 57.6 65.3 55.6 66.3" stroke={RIM} strokeWidth={1} fill="none" strokeLinecap="round" opacity={0.8} />

        {/* short crop */}
        <Path d="M31 38 C29.6 22 38 10.8 50 10.8 C62 10.8 70.4 22 69 38 C68.4 34 67.8 31 66.8 28.6 C66.2 25.6 63.8 23.6 60.2 23 C55.2 22.2 44.8 22.2 39.8 23 C36.2 23.6 33.8 25.6 33.2 28.6 C32.2 31 31.6 34 31 38 Z" fill="url(#cHair)" />
        <Path d="M38 16 C42 13.8 47 13 52 13.4" stroke="#FFFFFF" strokeOpacity={0.18} strokeWidth={1.6} fill="none" strokeLinecap="round" />
        <Path d="M39.8 23 C44.8 22.2 55.2 22.2 60.2 23" stroke="#000" strokeOpacity={0.25} strokeWidth={0.8} fill="none" />

        {/* brows */}
        <Path d={brow} stroke={INK} strokeWidth={2.6} strokeLinecap="round" fill="none" />
        <Path d={mirror(brow)} stroke={INK} strokeWidth={2.6} strokeLinecap="round" fill="none" />

        {/* eyes */}
        {eye(42)}
        {eye(58)}

        {/* nose: bridge highlight, shadow side, nostrils */}
        <Path d="M49.2 40.5 L48.9 49.5" stroke="#FFFFFF" strokeOpacity={0.35} strokeWidth={1.1} strokeLinecap="round" />
        <Path d="M51.6 41 C53 46 54.2 50 53.2 52.1 C52.2 53.2 50.2 53.4 48.6 52.9" stroke="#000" strokeOpacity={0.32} strokeWidth={1.1} fill="none" strokeLinecap="round" />
        <Ellipse cx="47.8" cy="52.3" rx="1.05" ry="0.6" fill="#000" opacity={0.35} />
        <Ellipse cx="52.2" cy="52.3" rx="1.05" ry="0.6" fill="#000" opacity={0.42} />
        <Ellipse cx="50" cy="54.4" rx="3.4" ry="0.9" fill="#000" opacity={0.08} />

        {/* mouth */}
        {speaking ? (
          <G>
            <Ellipse cx="50" cy="58.6" rx={talk[0]} ry={talk[1]} fill="#2A2228" />
            <Path d={`M${50 - talk[0] + 0.8} ${58.6 - talk[1] + 0.5} L${50 + talk[0] - 0.8} ${58.6 - talk[1] + 0.5}`} stroke="#F2F2F4" strokeWidth={Math.min(1, talk[1] * 0.45)} strokeLinecap="round" />
          </G>
        ) : smileBig ? (
          <G>
            <Path d="M44.2 57.2 Q50 63 55.8 57.2 Q50 59.4 44.2 57.2 Z" fill="#2A2228" />
            <Path d="M45.6 57.9 Q50 59.6 54.4 57.9" stroke="#F2F2F4" strokeWidth={0.9} fill="none" strokeLinecap="round" />
          </G>
        ) : (
          <Path d={p === 2 ? 'M45.2 58.2 L54.8 58.2' : 'M45 57.9 Q50 60 55 57.9'} stroke="#4A3E46" strokeWidth={1.6} fill="none" strokeLinecap="round" />
        )}
        <Path d="M48 60.6 Q50 61.2 52 60.6" stroke="#FFFFFF" strokeOpacity={0.25} strokeWidth={0.9} fill="none" strokeLinecap="round" />
        <Ellipse cx="50" cy="62" rx="3.4" ry="0.8" fill="#000" opacity={0.12} />
        <Path d="M47.6 65 Q50 65.9 52.4 65" stroke="#000" strokeOpacity={0.14} strokeWidth={0.9} fill="none" strokeLinecap="round" />
      </Svg>
    </View>
  );
}
