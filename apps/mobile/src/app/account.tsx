// RoamCut. Author: Ajay Reddy Gopu
import { File, Paths } from 'expo-file-system';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Platform } from 'react-native';
import { Art } from '@/components/art';
import { TwoStep } from '@/components/two-step';
import { Body, Field, Notice, Pill, Rise, Screen, Title } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

/** Change a name, download everything, or delete the account. */
export default function Account() {
  const { profile, session, reload } = useSession();
  const [name, setName] = useState(profile?.display_name ?? '');
  const [sure, setSure] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);

  /** Saves the display name. */
  async function rename() {
    const { error } = await supabase.from('profiles').update({ display_name: name.trim() || null }).eq('id', profile!.id);
    setNotice(error ? { text: 'We could not save that. Try again.', error: true } : { text: 'Saved.' });
    await reload();
  }

  /** Saves a copy of everything RoamCut holds about this person. */
  async function download() {
    setBusy('download');
    const answer = await api<object>('GET', '/v1/me/export');
    setBusy('');
    if (!answer.ok) return setNotice({ text: answer.message, error: true });
    const text = JSON.stringify(answer.data, null, 2);
    if (Platform.OS === 'web') {
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: 'roamcut-data.json' });
      link.click();
    } else {
      const file = new File(Paths.cache, 'roamcut-data.json');
      if (file.exists) file.delete();
      file.create();
      file.write(text);
      await Sharing.shareAsync(file.uri, { mimeType: 'application/json' });
    }
    setNotice({ text: 'Your data is ready.' });
  }

  /** Deletes the account for good, then signs out. */
  async function remove() {
    setBusy('delete');
    const answer = await api('DELETE', '/v1/me');
    setBusy('');
    if (answer.ok) await supabase.auth.signOut({ scope: 'local' });
    else setNotice({ text: answer.message, error: true });
  }

  return (
    <Screen back title="Privacy and account">
      <Rise><Art name="shield" height={150} /></Rise>
      {notice && <Notice {...notice} />}
      <Rise style={{ gap: 12 }}>
        <Body>{session?.user.email}</Body>
        <Field label="Your name" maxLength={80} value={name} onChangeText={setName} />
        <Pill label="Save name" disabled={name.trim() === (profile?.display_name ?? '')} onPress={() => void rename()} />
      </Rise>
      <TwoStep />
      <Pill label="Read the terms and privacy notice" onPress={() => router.push('/legal')} />
      <Rise order={2} style={{ gap: 10 }}>
        <Title small>Download your data</Title>
        <Body>One file with your profile, clips, bills, passes, messages and everything else we hold.</Body>
        <Pill kind="solid" disabled={!!busy} label={busy === 'download' ? 'Collecting…' : 'Download my data'} onPress={() => void download()} />
      </Rise>
      <Rise order={3} style={{ gap: 10 }}>
        <Title small>Delete your account</Title>
        <Body>This removes your account, clips and photos, and stops any plan. It cannot be undone.</Body>
        <Field label="Type DELETE to go ahead" autoCapitalize="characters" value={sure} onChangeText={setSure} />
        <Pill kind="outline" disabled={sure.trim() !== 'DELETE' || !!busy} label={busy === 'delete' ? 'Deleting…' : 'Delete my account'} onPress={() => void remove()} />
      </Rise>
    </Screen>
  );
}
