// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import Animated, { FadeInDown, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon, type IconName } from './icon';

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
        disabled={disabled} onPress={onPress}
        onPressIn={() => { scale.value = withSpring(0.95); }}
        onPressOut={() => { scale.value = withSpring(1, { damping: 9 }); }}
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

/** A row that opens another screen. */
export function Row({ icon, name, about, badge, onPress }: { icon: IconName; name: string; about?: string; badge?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row, pressed && { backgroundColor: palette.cream }]}>
      <View style={styles.rowIcon}><Icon name={icon} /></View>
      <View style={styles.grow}><Text style={styles.rowName}>{name}</Text>{!!about && <Text style={styles.small}>{about}</Text>}</View>
      {badge ? <View style={{ alignSelf: 'center' }}><Tag text={badge} /></View> : <Icon name="next" size={18} />}
    </Pressable>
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
      {options.map((o) => <Pill key={o.value} style={styles.choice} kind={o.value === value ? 'chosen' : 'quiet'} label={o.label} onPress={() => onChange(o.value)} />)}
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
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={palette.outline} {...input} style={[styles.input, input.multiline && styles.tall, input.style]} />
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
  compact: { minHeight: 46, paddingHorizontal: 13 },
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
  tall: { borderRadius: 26, minHeight: 120, paddingVertical: 14, textAlignVertical: 'top' },
  header: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  back: { alignItems: 'center', backgroundColor: palette.cream, borderRadius: 24, height: 46, justifyContent: 'center', width: 46 },
  grow: { flex: 1, minWidth: 0 },
  row: { alignItems: 'center', borderRadius: 24, flexDirection: 'row', gap: 14, marginHorizontal: -8, minHeight: 66, paddingHorizontal: 8, paddingVertical: 8 },
  rowIcon: { alignItems: 'center', backgroundColor: palette.biscuit, borderRadius: 18, height: 48, justifyContent: 'center', width: 48 },
  rowName: { color: palette.ink, fontFamily: font.semibold, fontSize: 17 },
  small: { color: palette.muted, fontFamily: font.regular, fontSize: 15, lineHeight: 21 },
  tag: { alignSelf: 'flex-start', backgroundColor: palette.biscuit, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 6 },
  tagText: { color: palette.ink, fontFamily: font.medium, fontSize: 14 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { flexGrow: 1 },
  switch: { alignItems: 'center', borderBottomColor: palette.line, borderBottomWidth: 1, flexDirection: 'row', gap: 14, paddingVertical: 14 },
  notice: { backgroundColor: palette.cream, borderColor: palette.cream, borderRadius: 22, borderWidth: 2, paddingHorizontal: 18, paddingVertical: 13 },
  noticeError: { borderColor: palette.espresso },
});
