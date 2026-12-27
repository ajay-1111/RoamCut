// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

export const font = {
  regular: 'InstrumentSans_400Regular',
  medium: 'InstrumentSans_500Medium',
  semibold: 'InstrumentSans_600SemiBold',
};

/** Slides content up in turn. Reanimated skips this when the phone asks for less motion. */
export function Rise({ order = 0, style, children }: { order?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  return (
    <Animated.View entering={FadeInDown.delay(order * 70).springify().damping(18)} style={style}>
      {children}
    </Animated.View>
  );
}

/** Page frame: fills the height, scrolls when short, and keeps a readable width on tablets. */
export function Screen({ title, header, children }: { title?: string; header?: ReactNode; children: ReactNode }) {
  const { width } = useWindowDimensions();
  return (
    <SafeAreaView edges={['top']} style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, width > 700 && styles.wide]} keyboardShouldPersistTaps="handled">
        {title && <Title>{title}</Title>}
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
  style?: StyleProp<ViewStyle>;
};

/** The one button. "main" carries the gradient: use it once per screen. */
export function Pill({ label, onPress, kind = 'quiet', disabled, style }: PillProps) {
  const scale = useSharedValue(1);
  const pressed = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const dark = kind !== 'quiet' && kind !== 'outline';
  const text = <Text style={[styles.pillText, { color: dark ? palette.white : kind === 'quiet' ? palette.mocha : palette.ink }]}>{label}</Text>;
  return (
    <Animated.View style={[pressed, disabled && styles.disabled, style]}>
      <Pressable
        accessibilityRole="button" accessibilityState={{ disabled, selected: kind === 'chosen' }}
        disabled={disabled} onPress={onPress}
        onPressIn={() => { scale.value = withSpring(0.95); }}
        onPressOut={() => { scale.value = withSpring(1, { damping: 9 }); }}
      >
        {kind === 'main' ? (
          <LinearGradient colors={palette.accent} locations={palette.accentStops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.2 }} style={styles.pill}>
            {text}
          </LinearGradient>
        ) : (
          <View style={[styles.pill, styles[kind]]}>{text}</View>
        )}
      </Pressable>
    </Animated.View>
  );
}

/** Our own switch, so it looks the same on every phone and stays in the palette. */
export function Toggle({ label, on, disabled, onChange }: { label: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: withSpring(on ? 24 : 0, { damping: 16 }) }] }));
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on, disabled }} aria-checked={on} disabled={disabled} hitSlop={8} onPress={() => onChange(!on)}>
      <View style={[styles.track, { backgroundColor: on ? palette.mocha : palette.outline }]}>
        <Animated.View style={[styles.knob, knob]} />
      </View>
    </Pressable>
  );
}

/** Soft panel that fades from foam to biscuit. */
export function Panel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <LinearGradient colors={[palette.foam, palette.biscuit]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.panel, style]}>
      {children}
    </LinearGradient>
  );
}

/** A labelled text box. */
export function Field({ label, ...input }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={palette.outline} {...input} style={[styles.input, input.style]} />
    </View>
  );
}

/** Says what happened. Errors use weight and a border, because the palette has no red. */
export function Notice({ text, error }: { text: string; error?: boolean }) {
  return (
    <View accessibilityLiveRegion="polite" style={[styles.notice, error && styles.noticeError]}>
      <Text style={[styles.body, { color: palette.ink, fontFamily: error ? font.semibold : font.medium }]}>{text}</Text>
    </View>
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
  solid: { backgroundColor: palette.mocha },
  quiet: { backgroundColor: palette.cream },
  outline: { backgroundColor: palette.white, borderColor: palette.outline, borderWidth: 1.5 },
  chosen: { backgroundColor: palette.ink },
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
  notice: { backgroundColor: palette.cream, borderColor: palette.cream, borderRadius: 22, borderWidth: 2, paddingHorizontal: 18, paddingVertical: 13 },
  noticeError: { borderColor: palette.espresso },
});
