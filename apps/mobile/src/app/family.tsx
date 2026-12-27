// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { palette } from '@roamcut/shared';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Art } from '@/components/art';
import { Body, font, Notice, Panel, Pill, Rise, Screen, Title, Toggle } from '@/components/ui';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

type Controls = Tables<'family_controls'>;
type Setting = 'camera_location' | 'save_clips' | 'trip_outfits';
const SETTINGS: { key: Setting; name: string; about: string }[] = [
  { key: 'camera_location', name: 'Use location for camera tips', about: 'Off until you switch it on' },
  { key: 'save_clips', name: 'Save clips to the phone', about: 'Clips stay private' },
  { key: 'trip_outfits', name: 'Trip outfits and weather', about: 'No location needed' },
];

/** Guardians choose settings here; children can only read them. */
export default function Family() {
  const { profile } = useSession();
  const [controls, setControls] = useState<Controls[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState('');
  const isChild = !!profile?.guardian_id;

  /** Reads the settings and the names of linked children. */
  const load = useCallback(async () => {
    const [rows, children] = await Promise.all([
      supabase.from('family_controls').select('*'),
      supabase.from('profiles').select('id, display_name').eq('guardian_id', profile?.id ?? ''),
    ]);
    if (rows.error || children.error) return setProblem('We could not load your family settings.');
    setControls(rows.data);
    setNames(Object.fromEntries(children.data.map((c) => [c.id, c.display_name ?? 'Your child'])));
  }, [profile?.id]);
  useEffect(() => { void load(); }, [load]);

  /** Makes a one-time code for the child to type in. */
  async function addChild() {
    const { data, error } = await supabase.rpc('create_family_code');
    if (error) setProblem(error.message);
    else { setCode(data); setProblem(''); }
  }

  /** Changes one setting. The screen shows the saved value, so a refusal is visible. */
  async function change(child: string, key: Setting, on: boolean) {
    const update: Partial<Record<Setting, boolean>> = { [key]: on };
    const { error } = await supabase.from('family_controls').update(update).eq('child_id', child);
    if (error) setProblem('We could not change that. Try again.');
    await load();
  }

  return (
    <Screen back title={isChild ? 'What your family can see' : 'Family'}>
      <Rise><Art name="shield" height={150} /></Rise>
      <Rise>
        <Panel>
          <Body style={{ color: palette.ink }}>
            {isChild
              ? 'Family controls are on. Your parent or guardian sees your name and these settings. They cannot see your clips.'
              : 'Link a child under 16. They can read every setting you choose, and you cannot see their clips.'}
          </Body>
        </Panel>
      </Rise>
      {!!problem && <Notice error text={problem} />}
      {controls.map((child, i) => (
        <Rise key={child.child_id} order={i + 1}>
          <Title small>{isChild ? 'Your settings' : names[child.child_id] ?? 'Your child'}</Title>
          {SETTINGS.map((s) => (
            <View key={s.key} style={styles.row}>
              <View style={styles.words}><Text style={styles.name}>{s.name}</Text><Body>{s.about}</Body></View>
              <Toggle label={s.name} disabled={isChild} on={child[s.key]} onChange={(on) => void change(child.child_id, s.key, on)} />
            </View>
          ))}
        </Rise>
      ))}
      <Rise order={3} style={{ gap: 4 }}>
        <Title small>Always off for under 16s</Title>
        <Body>Live map posts, public profile, payments and brand deals.</Body>
      </Rise>
      <Rise order={4} style={{ gap: 12, marginTop: 'auto' }}>
        {!!code && (
          <Panel><Body>Read this code to your child. It lasts 15 minutes.</Body><Text selectable style={styles.code}>{code}</Text></Panel>
        )}
        {!isChild && <Pill kind="main" label={code ? 'Make a new code' : 'Add a child'} onPress={addChild} />}
      </Rise>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'center', borderBottomColor: palette.line, borderBottomWidth: 1, flexDirection: 'row', gap: 14, paddingVertical: 16 },
  words: { flex: 1 },
  name: { color: palette.ink, fontFamily: font.semibold, fontSize: 17 },
  code: { color: palette.ink, fontFamily: font.semibold, fontSize: 32, letterSpacing: 4 },
});
