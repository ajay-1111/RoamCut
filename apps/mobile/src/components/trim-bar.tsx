// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import { useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import { font } from './ui';

const SHORTEST = 0.5;
const HANDLE = 30;

/** Two handles that choose which part of a clip to keep. */
export function TrimBar({ length, start, end, onChange }: { length: number; start: number; end: number; onChange: (start: number, end: number) => void }) {
  const [width, setWidth] = useState(1);
  // The gestures are made once, so they read the newest values from here.
  const now = useRef({ length, start, end, width, from: 0, onChange });
  Object.assign(now.current, { length, start, end, width, onChange });

  /** Moves one end, keeping at least half a second between them. */
  function move(which: 'start' | 'end', to: number) {
    const v = now.current;
    if (which === 'start') v.onChange(Math.min(Math.max(to, 0), v.end - SHORTEST), v.end);
    else v.onChange(v.start, Math.max(Math.min(to, v.length), v.start + SHORTEST));
  }
  const gesture = (which: 'start' | 'end') => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { now.current.from = now.current[which]; },
    onPanResponderMove: (_, { dx }) => move(which, now.current.from + (dx / now.current.width) * now.current.length),
  });
  const gestures = useRef({ start: gesture('start'), end: gesture('end') }).current;

  const left = (start / length) * width;
  const right = (end / length) * width;
  return (
    <View style={styles.bar} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <View style={[styles.kept, { left, width: Math.max(right - left, HANDLE * 2) }]}><Text style={styles.time}>{`${(end - start).toFixed(1)}s`}</Text></View>
      {(['start', 'end'] as const).map((which) => (
        <View
          key={which} {...gestures[which].panHandlers} hitSlop={12}
          accessible accessibilityRole="adjustable" accessibilityLabel={which === 'start' ? 'Start of the clip' : 'End of the clip'}
          accessibilityValue={{ text: `${(which === 'start' ? start : end).toFixed(1)} seconds` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => move(which, now.current[which] + (nativeEvent.actionName === 'increment' ? 0.5 : -0.5))}
          style={[styles.handle, { left: which === 'start' ? left : Math.max(right, left + HANDLE * 2) - HANDLE }]}
        ><View style={styles.grip} /></View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: palette.biscuit, borderRadius: 20, height: 58, overflow: 'hidden' },
  kept: { alignItems: 'center', backgroundColor: palette.mocha, borderRadius: 20, height: 58, justifyContent: 'center', position: 'absolute' },
  time: { color: palette.white, fontFamily: font.semibold, fontSize: 16, userSelect: 'none' },
  handle: { alignItems: 'center', backgroundColor: palette.ink, borderRadius: 14, height: 58, justifyContent: 'center', position: 'absolute', width: HANDLE },
  grip: { backgroundColor: palette.vanilla, borderRadius: 2, height: 22, width: 4 },
});
