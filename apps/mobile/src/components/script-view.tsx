// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Script } from '@/lib/api';
import { Body, font, Notice, Pill, Rise, Title } from './ui';

/** A script with the source behind each line. Without a script, it shows the facts. */
export function ScriptView({ script }: { script: Script }) {
  const [open, setOpen] = useState(!script.story);
  return (
    <View style={{ gap: 14 }}>
      {!!script.note && <Notice text={`${script.note}. Here are the facts, ready for your own words.`} />}
      {script.story?.lines.map((line, i) => (
        <Rise key={i} order={i} style={styles.line}>
          <Text style={styles.number}>{i + 1}</Text>
          <Text style={styles.say}>{line.say}</Text>
        </Rise>
      ))}
      {script.story && <Body>{`${script.story.framing}. Music that suits it: about ${script.story.bpm} beats a minute.`}</Body>}
      {script.facts.length > 0 && <Pill label={open ? 'Hide the sources' : 'See where the facts come from'} onPress={() => setOpen(!open)} />}
      {open && script.facts.map((fact, i) => (
        <Rise key={fact.url} order={i} style={styles.fact}>
          <Title small>{fact.title}</Title>
          <Body>{fact.text.length > 260 ? `${fact.text.slice(0, 260)}…` : fact.text}</Body>
          <Pill label="Read it on Wikipedia" onPress={() => void WebBrowser.openBrowserAsync(fact.url)} />
        </Rise>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  line: { alignItems: 'flex-start', flexDirection: 'row', gap: 14 },
  number: { backgroundColor: palette.mocha, borderRadius: 15, color: palette.white, fontFamily: font.semibold, fontSize: 15, height: 30, lineHeight: 30, overflow: 'hidden', textAlign: 'center', width: 30 },
  say: { color: palette.ink, flex: 1, fontFamily: font.medium, fontSize: 20, lineHeight: 28 },
  fact: { backgroundColor: palette.cream, borderRadius: 24, gap: 8, padding: 18 },
});
