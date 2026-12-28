// RoamCut. Author: Ajay Reddy Gopu
import { looks, palette, type LookName } from '@roamcut/shared';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { card, font, tap } from './ui';

/** Chooses the style a film is made in. The first choice is whatever suits the screen. */
export function LookPicker({ value, none, onChange }: { value: LookName | null; none: { name: string; about: string }; onChange: (look: LookName | null) => void }) {
  const choices: [LookName | null, { name: string; about: string }][] = [[null, none], ...(Object.entries(looks) as [LookName, { name: string; about: string }][])];
  return (
    <View accessibilityRole="radiogroup" style={styles.grid}>
      {choices.map(([id, look]) => (
        <Pressable key={look.name} accessibilityRole="radio" accessibilityState={{ checked: id === value }} aria-checked={id === value} accessibilityLabel={`${look.name}, ${look.about}`} onPress={() => { tap(); onChange(id); }} style={[styles.look, id === value && styles.on]}>
          <Text style={styles.name}>{look.name}</Text>
          <Text style={styles.about}>{look.about}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  look: { ...card, flexBasis: '46%', flexGrow: 1, gap: 4, padding: 16 },
  on: { borderColor: palette.blue, borderWidth: 2 },
  name: { color: palette.ink, fontFamily: font.semibold, fontSize: 16 },
  about: { color: palette.muted, fontFamily: font.regular, fontSize: 14 },
});
