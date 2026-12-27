// RoamCut. Author: Ajay Reddy Gopu
import { palette, tones } from '@roamcut/shared';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import {
  Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
  type PressableProps, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import Animated, { FadeInDown, FadeInUp, LinearTransition, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, type IconName } from './icon';

export const font = {
  regular: 'InstrumentSans_400Regular',
  medium: 'InstrumentSans_500Medium',
  semibold: 'InstrumentSans_600SemiBold',
};

/** The look of every card: white, a thin line and a soft shadow. */
export const card: ViewStyle = {
  backgroundColor: palette.white, borderColor: palette.line, borderRadius: 24, borderWidth: 1,
  boxShadow: '0 8px 24px -16px rgba(42, 29, 23, 0.35)',
};

/** A light tap that the hand can feel. Browsers do not have it. */
export function tap(kind: 'light' | 'done' = 'light') {
  if (Platform.OS === 'web') return;
  if (kind === 'done') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  else void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

/** Anything that can be pressed: it dips under the finger, then springs back. */
export function Touch({ children, style, onPress, ...rest }: Omit<PressableProps, 'style' | 'children'> & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const scale = useSharedValue(1);
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[pressed, style]}>
      <Pressable
        accessibilityRole="button" {...rest} style={{ flexGrow: 1 }}
        onPress={(event) => { tap(); onPress?.(event); }}
        onPressIn={() => { scale.value = withTiming(0.96, { duration: 90 }); }}
        onPressOut={() => { scale.value = withSpring(1, { damping: 11, stiffness: 220 }); }}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/** Slides content up in turn. Reanimated skips this when the phone asks for less motion. */
export function Rise({ order = 0, style, children }: { order?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <Animated.View entering={FadeInDown.delay(order * 60).springify().damping(18)} layout={LinearTransition.springify().damping(20)} style={style}>
      {children}
    </Animated.View>
  );
}

/** Goes back, or home when a link opened this screen directly. */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Page frame: fills the height, scrolls when short, and keeps a readable width on tablets. */
export function Screen({ title, header, back, children }: { title?: string; header?: ReactNode; back?: boolean; children: ReactNode }) {
  const { width } = useWindowDimensions();
  return (
    <SafeAreaView edges={back ? ['top', 'bottom'] : ['top']} style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, width > 700 && styles.wide]} keyboardShouldPersistTaps="handled">
        {back ? (
          <View style={styles.header}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={goBack} style={styles.back}><Icon name="back" /></Pressable>
            <View style={styles.grow}>{title && <Title>{title}</Title>}</View>
          </View>
        ) : title && <Title>{title}</Title>}
        {header}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

/** A heading; `small` is for sections. */
export function Title({ children, small }: { children: ReactNode; small?: boolean }) {
  return <Text accessibilityRole="header" style={small ? styles.subtitle : styles.title}>{children}</Text>;
}

/** Ordinary reading text. */
export function Body({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.body, style]}>{children}</Text>;
}

type PillProps = {
  label: string;
  onPress: () => void;
  kind?: 'main' | 'solid' | 'quiet' | 'outline' | 'chosen';
  disabled?: boolean;
  /** Fits several in one row. Still at least 44 points tall. */
  small?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** The one button. "main" carries the gradient: use it once per screen. */
export function Pill({ label, onPress, kind = 'quiet', disabled, small, style }: PillProps) {
  const scale = useSharedValue(1);
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const dark = kind !== 'quiet' && kind !== 'outline';
  const text = <Text style={[styles.pillText, small && { fontSize: 15 }, { color: dark ? palette.white : kind === 'quiet' ? palette.mocha : palette.ink }]}>{label}</Text>;
  return (
    <Animated.View style={[pressed, disabled && styles.disabled, style]}>
      <Pressable
        accessibilityRole="button" accessibilityState={{ disabled, selected: kind === 'chosen' }}
        disabled={disabled} onPress={() => { tap(); onPress(); }}
        onPressIn={() => { scale.value = withTiming(0.95, { duration: 90 }); }}
        onPressOut={() => { scale.value = withSpring(1, { damping: 9, stiffness: 220 }); }}
      >
        {kind === 'main' ? (
          <LinearGradient colors={palette.accent} locations={palette.accentStops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.2 }} style={[styles.pill, small && styles.compact]}>
            {text}
          </LinearGradient>
        ) : (
          <View style={[styles.pill, styles[kind], small && styles.compact]}>{text}</View>
        )}
      </Pressable>
    </Animated.View>
  );
}

/** Our own switch, so it looks the same on every phone and stays in the palette. */
export function Toggle({ label, on, disabled, onChange }: { label: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  const at = useSharedValue(on ? 24 : 0);
  useEffect(() => { at.value = withSpring(on ? 24 : 0, { damping: 16 }); }, [at, on]);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: at.value }] }));
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on, disabled }} aria-checked={on} disabled={disabled} hitSlop={8} onPress={() => { tap(); onChange(!on); }}>
      <View style={[styles.track, { backgroundColor: on ? palette.blue : palette.outline }]}>
        <Animated.View style={[styles.knob, knob]} />
      </View>
    </Pressable>
  );
}

/** A white card with a thin line and a soft shadow. */
export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[card, styles.panel, style]}>{children}</View>
  );
}

/** A row that opens another screen. */
export function Row({ icon, name, about, badge, onPress }: { icon: IconName; name: string; about?: string; badge?: string; onPress: () => void }) {
  return (
    <Touch onPress={onPress}><View style={styles.row}>
      <View style={styles.rowIcon}><Icon name={icon} size={30} lively /></View>
      <View style={styles.grow}><Text style={styles.rowName}>{name}</Text>{!!about && <Text style={styles.small}>{about}</Text>}</View>
      {badge ? <View style={{ alignSelf: 'center' }}><Tag text={badge} /></View> : <Icon name="next" size={18} color={palette.outline} />}
    </View></Touch>
  );
}

/** A short label. */
export function Tag({ text }: { text: string }) {
  return <View style={styles.tag}><Text style={styles.tagText}>{text}</Text></View>;
}

/** Two or more choices where one is always picked. */
export function Choices<T extends string>({ options, value, onChange }: { options: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <View accessibilityRole="radiogroup" style={styles.choices}>
      {options.map((o) => <Pill key={o.value} small={options.length > 3} style={styles.choice} kind={o.value === value ? 'chosen' : 'quiet'} label={o.label} onPress={() => onChange(o.value)} />)}
    </View>
  );
}

/** A setting with a switch. */
export function Switch({ name, about, on, disabled, onChange }: { name: string; about?: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <View style={styles.switch}>
      <View style={styles.grow}><Text style={styles.rowName}>{name}</Text>{!!about && <Text style={styles.small}>{about}</Text>}</View>
      <Toggle label={name} on={on} disabled={disabled} onChange={onChange} />
    </View>
  );
}

/** A labelled text box. */
export function Field({ label, ...input }: TextInputProps & { label: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={palette.outline} selectionColor={palette.blue} {...input} onFocus={(e) => { setFocused(true); input.onFocus?.(e); }} onBlur={(e) => { setFocused(false); input.onBlur?.(e); }} style={[styles.input, focused && styles.focused, input.multiline && styles.tall, input.style]} />
    </View>
  );
}

/** Says what happened. Errors use weight and a border, so they never depend on colour. */
export function Notice({ text, error }: { text: string; error?: boolean }) {
  return (
    <Animated.View entering={FadeInUp.springify().damping(16)} accessibilityLiveRegion="polite" style={[styles.notice, error && styles.noticeError]}>
      <Text style={[styles.body, { color: palette.ink, fontFamily: error ? font.semibold : font.medium }]}>{text}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.white },
  content: { flexGrow: 1, gap: 16, padding: 20, paddingBottom: 28 },
  wide: { alignSelf: 'center', maxWidth: 640, width: '100%' },
  title: { color: palette.ink, fontFamily: font.medium, fontSize: 28, letterSpacing: -0.5, lineHeight: 32 },
  subtitle: { color: palette.ink, fontFamily: font.medium, fontSize: 19, letterSpacing: -0.3 },
  body: { color: palette.muted, fontFamily: font.regular, fontSize: 16, lineHeight: 23 },
  pill: { alignItems: 'center', borderRadius: 999, justifyContent: 'center', minHeight: 50, paddingHorizontal: 22 },
  pillText: { fontFamily: font.medium, fontSize: 16 },
  compact: { minHeight: 46, paddingHorizontal: 13 },
  solid: { backgroundColor: palette.red },
  quiet: { backgroundColor: palette.mist },
  outline: { backgroundColor: palette.white, borderColor: palette.outline, borderWidth: 1.5 },
  chosen: { backgroundColor: palette.mocha },
  disabled: { opacity: 0.65 },
  track: { borderRadius: 18, height: 36, justifyContent: 'center', padding: 4, width: 60 },
  knob: { backgroundColor: palette.white, borderRadius: 14, height: 28, width: 28 },
  panel: { borderRadius: 28, gap: 6, padding: 22 },
  field: { gap: 7 },
  label: { color: palette.ink, fontFamily: font.medium, fontSize: 15 },
  input: {
    backgroundColor: palette.white, borderColor: palette.outline, borderRadius: 999, borderWidth: 1.5,
    color: palette.ink, fontFamily: font.regular, fontSize: 17, minHeight: 52, paddingHorizontal: 20,
  },
  focused: { backgroundColor: palette.white, borderColor: palette.blue, borderWidth: 2 },
  tall: { borderRadius: 26, minHeight: 120, paddingVertical: 14, textAlignVertical: 'top' },
  header: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  back: { alignItems: 'center', backgroundColor: palette.mist, borderRadius: 24, height: 46, justifyContent: 'center', width: 46 },
  grow: { flex: 1, minWidth: 0 },
  row: { alignItems: 'center', borderRadius: 24, flexDirection: 'row', gap: 14, marginHorizontal: -8, minHeight: 66, paddingHorizontal: 8, paddingVertical: 8 },
  rowName: { color: palette.ink, fontFamily: font.semibold, fontSize: 17 },
  small: { color: palette.muted, fontFamily: font.regular, fontSize: 15, lineHeight: 21 },
  rowIcon: { alignItems: 'center', width: 42 },
  tag: { alignSelf: 'flex-start', backgroundColor: palette.mist, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 6 },
  tagText: { color: palette.ink, fontFamily: font.medium, fontSize: 14 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { flexGrow: 1 },
  switch: { alignItems: 'center', borderBottomColor: palette.line, borderBottomWidth: 1, flexDirection: 'row', gap: 14, paddingVertical: 14 },
  notice: { backgroundColor: palette.mist, borderColor: palette.mist, borderRadius: 22, borderWidth: 2, paddingHorizontal: 18, paddingVertical: 13 },
  noticeError: { borderColor: palette.ink },
});

/** Someone's first letter inside a gradient ring. */
export function Initial({ name, size = 42, turn = 1 }: { name: string; size?: number; turn?: number }) {
  const tone = tones[(['blue', 'red', 'mocha'] as const)[turn % 3]!];
  return (
    <LinearGradient colors={tone} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: size / 2, height: size, padding: 2, width: size }}>
      <View style={{ alignItems: 'center', backgroundColor: palette.white, borderRadius: size / 2, flex: 1, justifyContent: 'center' }}>
        <Text style={{ color: tone[0], fontFamily: font.semibold, fontSize: size * 0.4 }}>{name[0]?.toUpperCase()}</Text>
      </View>
    </LinearGradient>
  );
}
