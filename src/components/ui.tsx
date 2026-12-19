import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ViewStyle, Pressable, TextInput, TextInputProps, ActivityIndicator, BackHandler, StyleProp } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors, font, radius, space, type } from '../theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** Page background: black, with one soft violet glow at the top edge. */
export function Screen({ children, glow = true }: { children: React.ReactNode; glow?: boolean }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {glow && <LinearGradient pointerEvents="none" colors={[colors.purpleGlow, 'rgba(109,64,230,0.06)', 'transparent']} locations={[0, 0.45, 1]}
        style={s.glow} start={{ x: 0.2, y: 0 }} end={{ x: 0.5, y: 1 }} />}
      {children}
    </View>
  );
}

/** Android hardware Back: runs `handler` while `enabled`, and consumes the press. */
export function useHardwareBack(handler: () => void, enabled = true) {
  const ref = useRef(handler); ref.current = handler;
  useEffect(() => {
    if (!enabled) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { ref.current(); return true; });
    return () => sub.remove();
  }, [enabled]);
}

/**
 * Back inside a Modal. Android sends hardware Back to the Modal's onRequestClose (BackHandler does not fire),
 * so a Modal owns a stack: sub-views (an edit form, an opened item) push a handler; Back runs the newest one
 * and only closes the Modal when the stack is empty.
 */
const ModalBackCtx = createContext<React.MutableRefObject<(() => void)[]> | null>(null);
export const ModalBackProvider = ModalBackCtx.Provider;
export function useModalBackStack() {
  const ref = useRef<(() => void)[]>([]);
  const run = () => { const f = ref.current[ref.current.length - 1]; if (f) { f(); return true; } return false; };
  return { ref, run };
}
export function useModalBack(handler: () => void, enabled: boolean) {
  const stack = useContext(ModalBackCtx);
  const h = useRef(handler); h.current = handler;
  useEffect(() => {
    if (!enabled || !stack) return;
    const f = () => h.current();
    stack.current.push(f);
    return () => { if (stack) stack.current = stack.current.filter((x) => x !== f); };
  }, [enabled, stack]);
}

type Tone = 'default' | 'accent' | 'warning' | 'success' | 'danger';
const toneBorder: Record<Tone, string> = { default: colors.border, accent: 'rgba(139,92,246,0.45)', warning: 'rgba(245,165,36,0.45)', success: 'rgba(52,211,153,0.4)', danger: 'rgba(248,113,113,0.45)' };

export function Card({ children, style, tone = 'default' }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; tone?: Tone }) {
  return <View style={[s.card, { borderColor: toneBorder[tone] }, style]}>{children}</View>;
}

/** Notice block for honest status messages (not configured, offline, caution). */
export function Notice({ text, tone = 'warning', icon, children }: { text: string; tone?: 'warning' | 'accent' | 'danger' | 'success'; icon?: IconName; children?: React.ReactNode }) {
  const c = tone === 'warning' ? colors.warning : tone === 'danger' ? colors.danger : tone === 'success' ? colors.success : colors.purpleBright;
  return (
    <View style={[s.notice, { borderColor: toneBorder[tone] }]}>
      <Ionicons name={icon ?? (tone === 'success' ? 'checkmark-circle' : tone === 'accent' ? 'information-circle' : 'alert-circle')} size={20} color={c} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}><Text style={[type.body, { fontSize: 15 }]}>{text}</Text>{children}</View>
    </View>
  );
}

export function Pill({ label, tone = 'purple' }: { label: string; tone?: 'purple' | 'success' | 'warning' | 'neutral' }) {
  const c = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : tone === 'neutral' ? colors.textDim : colors.purpleBright;
  return (
    <View style={[s.pill, { backgroundColor: tone === 'neutral' ? 'rgba(255,255,255,0.06)' : c + '1F' }]}>
      <Text style={{ color: c, fontSize: 12, fontFamily: font.semibold, lineHeight: 16 }}>{label}</Text>
    </View>
  );
}

/** Wraps a press handler so a double tap cannot run it twice; async handlers lock until they settle. */
function useGuardedPress(onPress?: () => unknown) {
  const [busy, setBusy] = useState(false);
  const last = useRef(0);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const press = onPress ? () => {
    const now = Date.now();
    if (busy || now - last.current < 450) return;
    last.current = now;
    const r = onPress();
    if (r && typeof (r as Promise<unknown>).then === 'function') {
      setBusy(true);
      (r as Promise<unknown>).finally(() => { if (mounted.current) setBusy(false); });
    }
  } : undefined;
  return { press, busy };
}

type ButtonProps = {
  label: string; onPress?: () => unknown; variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'sm'; icon?: IconName; disabled?: boolean; loading?: boolean; full?: boolean; style?: StyleProp<ViewStyle>;
};
/** The one button. Primary is the single main action on a screen; secondary for the rest; ghost for low-emphasis links. */
export function Button({ label, onPress, variant = 'secondary', size = 'md', icon, disabled, loading, full, style }: ButtonProps) {
  const { press, busy } = useGuardedPress(onPress);
  const off = disabled || !onPress;
  const spin = loading || busy;
  const fg = variant === 'primary' ? '#FFFFFF' : variant === 'danger' ? colors.danger : variant === 'ghost' ? colors.purpleBright : colors.text;
  const bg = variant === 'primary' ? colors.purpleFill : variant === 'danger' ? 'rgba(248,113,113,0.1)' : variant === 'ghost' ? 'transparent' : colors.surfaceHigh;
  const h = size === 'sm' ? 44 : 54;
  return (
    <Pressable onPress={off || spin ? undefined : press} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: off, busy: spin }}
      style={({ pressed }) => [
        { height: h, borderRadius: radius.pill, backgroundColor: bg, paddingHorizontal: size === 'sm' ? 16 : 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: full === false ? 'flex-start' : full ? 'stretch' : size === 'sm' ? 'flex-start' : 'stretch' },
        variant === 'secondary' && { borderWidth: 1, borderColor: colors.border },
        variant === 'ghost' && { paddingHorizontal: 4 },
        off && { opacity: 0.4 },
        pressed && !off && { opacity: 0.8, transform: [{ scale: 0.985 }] },
        style,
      ]}>
      {spin ? <ActivityIndicator color={fg} size="small" /> : icon ? <Ionicons name={icon} size={size === 'sm' ? 16 : 19} color={fg} /> : null}
      <Text style={{ color: fg, fontFamily: font.semibold, fontSize: size === 'sm' ? 14 : 16, lineHeight: 20 }}>{label}</Text>
    </Pressable>
  );
}

/** Back-compat name used across screens. No handler means it renders disabled (never a button that silently does nothing). */
export function PrimaryButton({ label, onPress, disabled, icon }: { label: string; onPress?: () => unknown; disabled?: boolean; icon?: IconName }) {
  return <Button label={label} onPress={onPress} variant="primary" disabled={disabled} icon={icon} full />;
}

export function IconButton({ icon, label, onPress, size = 44, tone = 'default' }: { icon: IconName; label: string; onPress?: () => unknown; size?: number; tone?: 'default' | 'accent' }) {
  const { press } = useGuardedPress(onPress);
  return (
    <Pressable onPress={press} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: tone === 'accent' ? colors.purpleFill : colors.surfaceHigh, borderWidth: tone === 'accent' ? 0 : 1, borderColor: colors.border }, pressed && { opacity: 0.75 }]}>
      <Ionicons name={icon} size={Math.round(size * 0.45)} color={colors.text} />
    </Pressable>
  );
}

/** Section title. The action only renders when it can actually do something. */
export function Heading({ title, action, onAction, style }: { title: string; action?: string; onAction?: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[s.heading, style]}>
      <Text style={[type.title, { fontSize: 18 }]} accessibilityRole="header">{title}</Text>
      {action && onAction ? <Pressable onPress={onAction} hitSlop={10} accessibilityRole="button" accessibilityLabel={`${title}: ${action}`}><Text style={s.link}>{action}</Text></Pressable> : null}
    </View>
  );
}

/** A grouped list surface; put Rows inside. */
export function Group({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[s.group, style]}>
      {items.map((c, i) => <React.Fragment key={i}>{i > 0 ? <View style={s.divider} /> : null}{c}</React.Fragment>)}
    </View>
  );
}

export function Row({ icon, title, subtitle, value, onPress, chevron, danger, right, iconColor }: {
  icon?: IconName; title: string; subtitle?: string; value?: string; onPress?: () => void; chevron?: boolean; danger?: boolean; right?: React.ReactNode; iconColor?: string;
}) {
  const body = (
    <View style={s.row}>
      {icon ? <View style={s.rowIcon}><Ionicons name={icon} size={18} color={danger ? colors.danger : iconColor ?? colors.purpleBright} /></View> : null}
      <View style={{ flex: 1 }}>
        <Text style={[type.body, danger && { color: colors.danger }]} numberOfLines={2}>{title}</Text>
        {subtitle ? <Text style={[type.caption, { marginTop: 1 }]} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {value ? <Text style={[type.caption, { marginLeft: 8 }]} numberOfLines={1}>{value}</Text> : null}
      {right}
      {(chevron ?? !!onPress) && !right ? <Ionicons name="chevron-forward" size={18} color={colors.textFaint} style={{ marginLeft: 6 }} /> : null}
    </View>
  );
  if (!onPress) return body;
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title} style={({ pressed }) => pressed && { backgroundColor: colors.surfaceHigher }}>{body}</Pressable>;
}

export function Meter({ value, tone = 'accent', height = 6, style }: { value: number; tone?: 'accent' | 'success'; height?: number; style?: StyleProp<ViewStyle> }) {
  const pct = Math.max(0, Math.min(1, value || 0));
  return (
    <View style={[{ height, borderRadius: height / 2, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' }, style]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}>
      <View style={{ width: `${pct * 100}%`, height, borderRadius: height / 2, backgroundColor: tone === 'success' ? colors.success : colors.purple }} />
    </View>
  );
}

export function Stat({ value, label, style }: { value: string | number; label: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={style}>
      <Text style={type.number}>{value}</Text>
      <Text style={[type.small, { marginTop: 2 }]}>{label}</Text>
    </View>
  );
}

/** Header for a sub-view or full-screen modal: back button + title. Also handles Android hardware Back. */
export function SubHeader({ title, onBack, backLabel = 'Back', right, hardwareBack = true }: { title?: string; onBack: () => void; backLabel?: string; right?: React.ReactNode; hardwareBack?: boolean }) {
  useHardwareBack(onBack, hardwareBack);
  return (
    <View style={{ marginBottom: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={backLabel} hitSlop={10} style={({ pressed }) => [s.back, pressed && { opacity: 0.7 }]}>
          <Ionicons name="chevron-back" size={20} color={colors.text} />
          <Text style={[type.label, { color: colors.textDim }]}>{backLabel}</Text>
        </Pressable>
        {right}
      </View>
      {title ? <Text style={[type.display, { marginTop: space.md }]} accessibilityRole="header">{title}</Text> : null}
    </View>
  );
}

export function Empty({ icon, title, body, children }: { icon: IconName; title: string; body?: string; children?: React.ReactNode }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIcon}><Ionicons name={icon} size={22} color={colors.purpleBright} /></View>
      <Text style={[type.title, { marginTop: 12 }]}>{title}</Text>
      {body ? <Text style={[type.caption, { marginTop: 4 }]}>{body}</Text> : null}
      {children ? <View style={{ marginTop: 14, alignSelf: 'stretch' }}>{children}</View> : null}
    </View>
  );
}

/* ---------- avatars: icons, not emoji ---------- */
export const AVATARS: IconName[] = ['flash', 'flame', 'barbell', 'rocket', 'planet', 'leaf', 'paw', 'diamond', 'moon', 'trophy', 'bicycle', 'football'];
const LEGACY: Record<string, IconName> = { '🙂': 'happy', '😎': 'glasses', '🦁': 'paw', '🐺': 'paw', '🦅': 'airplane', '🐉': 'flame', '🦊': 'paw', '🐻': 'paw', '🚀': 'rocket', '🔥': 'flame', '⚡': 'flash', '👑': 'trophy' };
export function avatarIcon(v: string): IconName | null {
  if ((AVATARS as string[]).includes(v) || v === 'happy' || v === 'glasses' || v === 'airplane') return v as IconName;
  return LEGACY[v] ?? null;
}
export function Avatar({ value, name, size = 48, ring }: { value: string; name?: string; size?: number; ring?: string }) {
  const icon = avatarIcon(value);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surfaceHigh, borderWidth: ring ? Math.max(2, size / 28) : 1, borderColor: ring ?? colors.border, alignItems: 'center', justifyContent: 'center' }}
      accessibilityLabel="Your avatar">
      {icon ? <Ionicons name={icon} size={size * 0.46} color={colors.text} /> : <Text style={{ fontFamily: font.display, fontSize: size * 0.44, color: colors.text }}>{(name || '?').slice(0, 1).toUpperCase()}</Text>}
    </View>
  );
}

/* ---------- inputs ---------- */
export function Field(p: TextInputProps & { label: string; error?: string; hint?: string }) {
  const [focus, setFocus] = useState(false);
  const { label, error, hint, style, ...rest } = p;
  return (
    <View style={{ marginBottom: 16 }}>
      <Text style={[type.label, { color: colors.textDim, marginBottom: 6 }]}>{label}</Text>
      <TextInput placeholderTextColor={colors.textFaint} accessibilityLabel={label} selectionColor={colors.purple} {...rest}
        onFocus={(e) => { setFocus(true); rest.onFocus?.(e); }} onBlur={(e) => { setFocus(false); rest.onBlur?.(e); }}
        style={[s.input, rest.multiline && { minHeight: 96, textAlignVertical: 'top', paddingTop: 14 }, focus && { borderColor: colors.purple }, !!error && { borderColor: colors.danger }, style]} />
      {error ? <Text style={[type.small, { color: colors.danger, marginTop: 6 }]}>{error}</Text> : hint ? <Text style={[type.small, { marginTop: 6 }]}>{hint}</Text> : null}
    </View>
  );
}

/** Top-level tab switch inside a screen or modal. */
export function Segmented<T extends string>({ options, value, onChange }: { options: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.seg} accessibilityRole="tablist">
      {options.map(([k, l]) => {
        const on = k === value;
        return (
          <Pressable key={k} onPress={() => onChange(k)} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={l} style={[s.segItem, on && s.segOn]}>
            <Text style={{ fontFamily: on ? font.semibold : font.medium, fontSize: 14, color: on ? colors.text : colors.textDim }} numberOfLines={1}>{l}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Selection control (toggle / single choice). For actions use Button. */
export function Chip({ label, on, onPress, disabled, icon }: { label: string; on?: boolean; onPress?: () => void; disabled?: boolean; icon?: IconName }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on, disabled }}
      style={({ pressed }) => [s.chip, on && s.chipOn, disabled && { opacity: 0.35 }, pressed && { opacity: 0.8 }]}>
      {on ? <Ionicons name="checkmark" size={15} color={colors.text} /> : icon ? <Ionicons name={icon} size={15} color={colors.textDim} /> : null}
      <Text style={{ color: on ? colors.text : colors.textDim, fontFamily: font.medium, fontSize: 14, lineHeight: 19 }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 360 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderRadius: radius.lg, padding: space.md },
  notice: { flexDirection: 'row', gap: 10, backgroundColor: colors.surface, borderWidth: 1, borderRadius: radius.md, padding: 14 },
  pill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 },
  link: { color: colors.purpleBright, fontFamily: font.semibold, fontSize: 14 },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong, marginLeft: 16 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, gap: 12 },
  rowIcon: { width: 32, height: 32, borderRadius: 10, backgroundColor: colors.purpleSoft, alignItems: 'center', justifyContent: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 6, paddingRight: 8 },
  empty: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg, alignItems: 'flex-start' },
  emptyIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.purpleSoft, alignItems: 'center', justifyContent: 'center' },
  input: { color: colors.text, backgroundColor: colors.surfaceHigh, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, fontFamily: font.regular },
  seg: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, padding: 4 },
  segItem: { flex: 1, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segOn: { backgroundColor: colors.surfaceHigher },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 44, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { borderColor: colors.purple, backgroundColor: colors.purpleSoft },
});
