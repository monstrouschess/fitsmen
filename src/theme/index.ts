/**
 * FITSMEN design tokens.
 * Black base, neutral charcoal surfaces, one violet accent. Green, amber and red only carry meaning
 * (done, caution, destructive). Barlow Condensed is the display face for titles and numbers;
 * Barlow is the interface face. Fonts are loaded in App.tsx; until they load the system font is used.
 */
export const colors = {
  bg: '#000000',
  surface: '#0D0D10',        // grouped lists, cards
  surfaceHigh: '#16161B',    // sheets, raised blocks, secondary buttons
  surfaceHigher: '#1F1F26',  // inputs, pressed rows
  border: 'rgba(255,255,255,0.07)',
  borderStrong: 'rgba(255,255,255,0.13)',
  purple: '#8B5CF6',         // the accent: selection, progress, dots (non-text, >= 3:1 on black)
  purpleFill: '#7C4DEB',     // filled buttons: white label at 5.1:1 (WCAG AA)
  purpleBright: '#B9A2FF',   // accent used as small text (links, values) for contrast on black
  purpleDeep: '#3B1C8C',
  purpleSoft: 'rgba(139,92,246,0.14)',
  purpleGlow: 'rgba(109,64,230,0.28)',
  text: '#F5F4F8',
  textDim: '#A09DAA',
  textFaint: '#8A8794',      // >= 4.6:1 on every surface
  success: '#34D399',
  warning: '#F5A524',
  danger: '#F87171',
};

export const radius = { xs: 8, sm: 12, md: 16, lg: 24, pill: 999 };
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };

export const font = {
  display: 'BarlowCondensed_700Bold',
  displayMedium: 'BarlowCondensed_600SemiBold',
  regular: 'Barlow_400Regular',
  medium: 'Barlow_500Medium',
  semibold: 'Barlow_600SemiBold',
};

export const type = {
  /** One per screen at most: the thing the screen is about. */
  hero: { fontFamily: font.display, fontSize: 48, lineHeight: 50, letterSpacing: -0.3, color: colors.text },
  display: { fontFamily: font.display, fontSize: 34, lineHeight: 38, letterSpacing: -0.2, color: colors.text },
  title: { fontFamily: font.semibold, fontSize: 17, lineHeight: 23, color: colors.text },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 23, color: colors.text },
  label: { fontFamily: font.medium, fontSize: 14, lineHeight: 19, color: colors.text },
  caption: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: colors.textDim },
  small: { fontFamily: font.medium, fontSize: 12, lineHeight: 16, color: colors.textDim },
  number: { fontFamily: font.displayMedium, fontSize: 28, lineHeight: 30, color: colors.text, fontVariant: ['tabular-nums' as const] },
};
