// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import { File, Paths } from 'expo-file-system';
import { useVideoPlayer } from 'expo-video';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { api } from '@/lib/api';
import type { Voice } from '@/lib/films';
import { Icon } from './icon';
import { font, Notice, Pill, tap } from './ui';

export type VoiceList = { languages: { code: string; name: string }[]; voices: Voice[] };

/** Chooses one voice: pick a language, listen, then tap the one that fits. `auto` offers to choose for them. */
export function VoicePicker({ list, value, auto, onChange }: { list: VoiceList; auto?: boolean; value: string; onChange: (voice: string) => void }) {
  const chosen = list.voices.find((v) => v.id === value);
  const [language, setLanguage] = useState(chosen?.language ?? value.split(':')[1] ?? list.languages[0]?.code ?? '');
  const [playing, setPlaying] = useState('');
  const [problem, setProblem] = useState('');
  const player = useVideoPlayer(null);
  const ours = value.startsWith('auto:');

  /** Plays a short sentence in that voice. */
  async function listen(voice: Voice) {
    setPlaying(voice.id);
    setProblem('');
    const answer = await api<{ wav_base64: string }>('POST', '/v1/voices/sample', { voice: voice.id });
    setPlaying('');
    if (!answer.ok) return setProblem(answer.message);
    let uri = `data:audio/wav;base64,${answer.data.wav_base64}`;
    if (Platform.OS !== 'web') {
      const file = new File(Paths.cache, `${voice.id}.wav`);
      if (!file.exists) { file.create(); file.write(answer.data.wav_base64, { encoding: 'base64' }); }
      uri = file.uri;
    }
    await player.replaceAsync(uri);
    player.play();
  }

  return (
    <View style={{ gap: 12 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {list.languages.map((l) => <Pill key={l.code} small kind={l.code === language ? 'chosen' : 'quiet'} label={l.name} onPress={() => { setLanguage(l.code); if (ours) onChange(`auto:${l.code}`); }} />)}
      </ScrollView>
      {problem ? <Notice error text={problem} /> : null}
      <View accessibilityRole="radiogroup" style={styles.grid}>
        {auto && (
          <Pressable accessibilityRole="radio" accessibilityState={{ checked: ours }} aria-checked={ours} accessibilityLabel="Choose for me, whoever suits the mood" onPress={() => { tap(); onChange(`auto:${language}`); }} style={[styles.voice, styles.words, { flexBasis: '100%', flexDirection: 'column', alignItems: 'flex-start' }, ours && styles.on]}>
            <Text style={styles.name}>Choose for me</Text><Text style={styles.about}>Whoever suits the mood</Text>
          </Pressable>
        )}
        {list.voices.filter((v) => v.language === language).map((v) => {
          const on = v.id === value;
          return (
            <View key={v.id} style={[styles.voice, on && styles.on]}>
              <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={`${v.name}, ${v.about}`} onPress={() => { tap(); onChange(v.id); }} style={styles.words}>
                <Text style={styles.name}>{v.name}</Text><Text style={styles.about}>{v.about}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Listen to ${v.name}`} disabled={!!playing} hitSlop={6} onPress={() => { tap(); void listen(v); }} style={[styles.play, playing === v.id && { opacity: 0.4 }]}>
                <Icon name="play" size={28} lively />
              </Pressable>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  voice: { alignItems: 'center', backgroundColor: palette.white, borderColor: palette.line, borderRadius: 20, borderWidth: 1.5, flexBasis: '46%', flexDirection: 'row', flexGrow: 1 },
  on: { borderColor: palette.blue, borderWidth: 2 },
  words: { flex: 1, minHeight: 60, justifyContent: 'center', paddingLeft: 16, paddingVertical: 8 },
  name: { color: palette.ink, fontFamily: font.semibold, fontSize: 16 },
  about: { color: palette.muted, fontFamily: font.regular, fontSize: 14 },
  play: { alignItems: 'center', height: 48, justifyContent: 'center', width: 48 },
});
