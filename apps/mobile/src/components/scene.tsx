// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

const MovingPath = Animated.createAnimatedComponent(Path);

/** The South Bank drawing: the wheel turns slowly and the light moves on the water. */
export function Scene({ height }: { height: number }) {
  const turn = useSharedValue(0);
  const drift = useSharedValue(0);
  useEffect(() => {
    turn.value = withRepeat(withTiming(360, { duration: 40000, easing: Easing.linear }), -1);
    drift.value = withRepeat(withTiming(12, { duration: 4000, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [turn, drift]);
  const wheel = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  const water = useAnimatedProps(() => ({ transform: [{ translateX: drift.value }] }));
  const size = height * 0.54;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel="Drawing of a riverside with a bridge and a big wheel" style={[styles.frame, { height }]}>
      <Svg width="100%" height="100%" viewBox="0 0 350 176" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        <Rect width="350" height="176" fill={palette.biscuit} />
        <Circle cx="262" cy="84" r="32" fill={palette.vanilla} />
        <Path d="M0 112V84h24V66h18v18h20V52h12v32h30v28zM296 112V72h16V58h14v14h24v40z" fill={palette.ink} />
        <Path d="M0 110h350v66H0z" fill={palette.mocha} />
        <Path d="M196 110c26-28 66-28 92 0" fill="none" stroke={palette.white} strokeWidth="5" />
        <Path d="M150 62l-20 48M150 62l20 48" stroke={palette.white} strokeWidth="3" />
        <MovingPath animatedProps={water} d="M20 128h40M90 146h54M226 126h60M238 138h36M246 150h20" stroke={palette.vanilla} strokeWidth="4" strokeLinecap="round" />
      </Svg>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Animated.View style={[styles.wheel, { width: size, height: size, top: height * 0.35 - size / 2, marginLeft: -size / 2 }, wheel]}>
          <Svg width="100%" height="100%" viewBox="-50 -50 100 100">
            <G stroke={palette.white} strokeWidth="3.5" fill="none">
              <Circle r="46" />
              <Path d="M0-46V46M-46 0H46M-32.500-32.500l65 65M32.500-32.500l-65 65" />
            </G>
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: 26, overflow: 'hidden' },
  wheel: { left: '43%', position: 'absolute' },
});
