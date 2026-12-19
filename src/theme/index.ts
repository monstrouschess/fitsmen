export const colors = {
  bg: '#000000',
  surface: '#0E0B14',
  surfaceHigh: '#17121F',
  border: 'rgba(255,255,255,0.08)',
  purple: '#8B5CF6',
  purpleDeep: '#4C1D95',
  purpleSoft: 'rgba(139,92,246,0.18)',
  text: '#F5F3FA',
  textDim: '#9A93A8',
  success: '#4ADE80',
  warning: '#FB923C',
};
export const radius = { sm: 12, md: 20, lg: 28, pill: 999 };
export const space = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 };
export const type = {
  display: { fontSize: 32, fontWeight: '700' as const, letterSpacing: -0.5, color: colors.text },
  title: { fontSize: 20, fontWeight: '600' as const, color: colors.text },
  body: { fontSize: 15, fontWeight: '400' as const, color: colors.text },
  caption: { fontSize: 13, fontWeight: '400' as const, color: colors.textDim },
};
