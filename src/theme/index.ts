/**
 * FITSMEN design tokens (light).
 * A quiet light-grey canvas with white surfaces, near-black ink for text and primary actions, and one violet
 * accent reserved for progress, selection and data. Green, amber and red only carry meaning (done, caution,
 * destructive). One typeface, Geist, in four weights; numbers use tabular figures.
 * Every text colour reaches WCAG AA (4.5:1) on every surface; scripts/test-design.ts checks it.
 */
const light = {
  bg: '#F4F4F6',             // canvas
  surface: '#FFFFFF',        // cards, grouped lists
  surfaceHigh: '#EEEEF1',    // secondary buttons, inputs, avatar wells
  surfaceHigher: '#E4E4E9',  // pressed rows
  border: 'rgba(12,12,20,0.07)',
  borderStrong: 'rgba(12,12,20,0.12)',
  ink: '#0B0B0F',            // primary buttons, strongest text
  onInk: '#FFFFFF',
  purple: '#5B3DF5',         // the accent: progress, selection, charts
  purpleFill: '#5B3DF5',     // filled accent controls (white label 6.1:1)
  purpleBright: '#4A2FD8',   // accent as text (links, values)
  purpleDeep: '#0B0B0F',     // kept for old call sites: strong fills now use ink
  purpleSoft: 'rgba(91,61,245,0.09)',
  purpleGlow: 'transparent',
  text: '#0B0B0F',
  textDim: '#5A5B65',
  textFaint: '#62636D',
  success: '#0A7340',
  warning: '#8F5208',
  danger: '#B42318',
  tint: 'rgba(12,12,20,0.06)',       // neutral pills, empty bar tracks
  successSoft: '#E8F5EE', dangerSoft: '#FDECEA',
};

/** Dark: the same roles on a near-black canvas. Text reaches WCAG AA on every surface (checked in scripts/test-design.ts). */
export const dark: typeof light = {
  bg: '#0B0B10', surface: '#16161D', surfaceHigh: '#20202A', surfaceHigher: '#2A2A35',
  border: 'rgba(255,255,255,0.08)', borderStrong: 'rgba(255,255,255,0.15)',
  ink: '#F4F4F6', onInk: '#0B0B0F',
  purple: '#8B6CFF', purpleFill: '#6C4DF7', purpleBright: '#A893FF', purpleDeep: '#F4F4F6',
  purpleSoft: 'rgba(139,108,255,0.16)', purpleGlow: 'transparent',
  text: '#F4F4F6', textDim: '#A6A7B1', textFaint: '#9496A0',
  success: '#3DD68C', warning: '#F5B85A', danger: '#FF7A6B',
  tint: 'rgba(255,255,255,0.08)', successSoft: 'rgba(61,214,140,0.14)', dangerSoft: 'rgba(255,122,107,0.14)',
};

/** Follows the phone's light or dark setting when the app starts. Outside React Native (tests) it is light. */
export const scheme: 'light' | 'dark' = (() => { try { return require('react-native').Appearance?.getColorScheme?.() === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } })();
export const colors = scheme === 'dark' ? dark : light;
export const lightColors = light;

/** Dark "game" cards (rank, leaderboard, challenges) that sit on the light canvas. Text shades reach 7:1 on gameBg. */
export const game = {
  bg: '#0E0E14',
  surface: '#17171F',
  line: 'rgba(255,255,255,0.08)',
  text: '#FFFFFF',
  dim: '#A2A3AD',
  track: 'rgba(255,255,255,0.10)',
};

export const radius = { xs: 8, sm: 12, md: 16, lg: 22, pill: 999 };
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };

export const font = {
  display: 'Geist_700Bold',
  displayMedium: 'Geist_600SemiBold',
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
};

export const type = {
  /** One per screen at most: the thing the screen is about. */
  hero: { fontFamily: font.display, fontSize: 38, lineHeight: 42, letterSpacing: -1.2, color: colors.text },
  display: { fontFamily: font.display, fontSize: 28, lineHeight: 33, letterSpacing: -0.8, color: colors.text },
  title: { fontFamily: font.semibold, fontSize: 17, lineHeight: 22, letterSpacing: -0.2, color: colors.text },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 23, letterSpacing: -0.1, color: colors.text },
  label: { fontFamily: font.medium, fontSize: 14, lineHeight: 19, color: colors.text },
  caption: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textDim },
  small: { fontFamily: font.medium, fontSize: 12.5, lineHeight: 16, color: colors.textDim },
  number: { fontFamily: font.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.6, color: colors.text, fontVariant: ['tabular-nums' as const] },
};
