// RoamCut. Author: Ajay Reddy Gopu
import { moods, palette, type MoodName } from '@roamcut/shared';
import { StyleSheet, Text, View } from 'react-native';
import { font, Pill } from './ui';

/** Chooses how a film feels, which sets its words, voice, music and speed together. */
export function MoodPicker({ value, none, onChange }: { value: MoodName | null; none: { name: string; about: string }; onChange: (mood: MoodName | null) => void }) {
  const choices = [[null, none], ...Object.entries(moods)] as [MoodName | null, { name: string; about: string }][];
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.grid}>
        {choices.map(([id, mood]) => <Pill key={mood.name} small kind={id === value ? 'chosen' : 'quiet'} label={mood.name} onPress={() => onChange(id)} />)}
      </View>
      <Text style={styles.about}>{(value ? moods[value] : none).about}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  about: { color: palette.muted, fontFamily: font.regular, fontSize: 15 },
});
