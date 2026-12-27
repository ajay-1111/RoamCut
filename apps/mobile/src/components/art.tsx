// RoamCut. Author: Ajay Reddy Gopu
import { art, gradients, type ArtName, type Layer } from '@roamcut/shared';
import { useEffect, useId } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

/** One of the shared drawings. It stands still when the phone asks for less motion. */
export function Art({ name, height, style }: { name: ArtName; height: number; style?: StyleProp<ViewStyle> }) {
  const { label, layers, wide } = art[name];
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={[{ height, overflow: 'hidden', borderRadius: 28 }, style]}>
      {(layers as Layer[]).map((layer, i) => <Moving key={i} layer={layer} fit={wide ? 'slice' : 'meet'} />)}
    </View>
  );
}

/** One layer and its motion. Transforms run on the UI thread, so scrolling stays smooth. */
function Moving({ layer, fit }: { layer: Layer; fit: 'slice' | 'meet' }) {
  const id = useId().replaceAll(':', '');
  const still = useReducedMotion();
  const t = useSharedValue(layer.motion === 'drop' && !still ? -1 : 0);
  useEffect(() => {
    if (still || layer.motion === 'still') return;
    if (layer.motion === 'drop') t.value = withDelay(250, withSpring(0, { damping: 9, stiffness: 90 }));
    else if (layer.motion === 'spin') t.value = withRepeat(withTiming(1, { duration: 40_000, easing: Easing.linear }), -1);
    else {
      const ease = { duration: { float: 2200, sway: 2600, drift: 5200, pulse: 3000, twinkle: 1300 }[layer.motion], easing: Easing.inOut(Easing.sin) };
      t.value = withDelay(layer.delay ?? 0, withRepeat(withSequence(withTiming(1, ease), withTiming(layer.motion === 'twinkle' ? 0 : -1, ease)), -1, true));
    }
  }, [t, still, layer]);
  const { motion } = layer;
  const moving = useAnimatedStyle(() => {
    const v = t.value;
    if (motion === 'float') return { transform: [{ translateY: v * 5 }] };
    if (motion === 'drift') return { transform: [{ translateX: v * 9 }] };
    if (motion === 'sway') return { transform: [{ rotate: `${v * 4}deg` }] };
    if (motion === 'spin') return { transform: [{ rotate: `${v * 360}deg` }] };
    if (motion === 'pulse') return { transform: [{ scale: 1 + v * 0.035 }] };
    if (motion === 'drop') return { opacity: 1 + v, transform: [{ translateY: v * 70 }] };
    if (motion === 'twinkle') return { opacity: 1 - v * 0.75, transform: [{ scale: 1 - v * 0.03 }] };
    return {};
  });
  const used = [...new Set(layer.shapes.map((s) => s.fill))].filter((f): f is keyof typeof gradients => !!f && f in gradients);
  const [x, y] = layer.at ?? [50, 50];
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
      {/* Turning points are measured on the drawing itself, so this box keeps its shape. */}
      <Animated.View style={[fit === 'slice' ? styles.slice : styles.meet, { transformOrigin: `${x}% ${y}%` }, moving]}>
        <Svg width="100%" height="100%" viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" style={{ overflow: 'visible' }}>
          <Defs>
            {used.map((name) => (
              <LinearGradient key={name} id={`${id}${name}`} x1="0" y1="0" x2={name === 'sky' || name === 'water' ? '0' : '1'} y2="1">
                {gradients[name].map((color, i, all) => <Stop key={color} offset={i / (all.length - 1)} stopColor={color} />)}
              </LinearGradient>
            ))}
          </Defs>
          {layer.shapes.map((s) => <Path key={s.d} d={s.d} fill={s.fill ? (s.fill in gradients ? `url(#${id}${s.fill})` : s.fill) : 'none'} stroke={s.stroke} strokeWidth={s.w} strokeLinecap="round" strokeLinejoin="round" />)}
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  // Fills the frame completely, cutting off whatever does not fit.
  slice: { aspectRatio: 1.6, minHeight: '100%', minWidth: '100%' },
  meet: { aspectRatio: 1.6, height: '100%' },
});
