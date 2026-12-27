// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { View } from 'react-native';
import { api, webUrl } from '@/lib/api';
import { Icon } from './icon';
import { Body, Field, Notice, Panel, Pill, tap, Title } from './ui';

export type Network = 'youtube' | 'instagram';
const TEXT = {
  youtube: { name: 'YouTube', counted: 'subscribers', place: 'channel description', icon: 'play', example: '@mayafilms' },
  instagram: { name: 'Instagram', counted: 'followers', place: 'bio or website link', icon: 'camera', example: '@maya.films' },
} as const;

/** Links one channel, so RoamCut counts its followers instead of trusting a typed number. */
export function Channel({ network, handle, linked, onChange }: { network: Network; handle: string | null; linked?: Tables<'linked_channels'>; onChange: () => Promise<void> }) {
  const text = TEXT[network];
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const link = `${webUrl}/c/${handle}`;

  /** Asks the server to read the channel. It must show this kit's link, which proves whose it is. */
  async function join() {
    setBusy(true);
    const result = await api<{ title: string; followers: number }>('POST', `/v1/kit/channels/${network}`, { channel: name.trim() });
    setBusy(false);
    if (!result.ok) return setNotice({ text: `${result.message.replace(/\.$/, '')}.`, error: true });
    await onChange();
    tap('done');
    setNotice({ text: `${result.data.title} is linked.` });
  }

  /** Forgets the channel and its count. */
  async function leave() {
    const result = await api('DELETE', `/v1/kit/channels/${network}`);
    if (!result.ok) return setNotice({ text: result.message, error: true });
    await onChange();
    setNotice({ text: `${text.name} is unlinked.` });
  }

  return (
    <Panel style={{ gap: 12 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}><Icon name={text.icon} size={32} lively /><Title small>{text.name}</Title></View>
      {notice && <Notice {...notice} />}
      {linked ? (
        <>
          <Body>{`${linked.title}, ${linked.followers.toLocaleString('en-GB')} ${text.counted}. We check it every day, so brands see it as checked.`}</Body>
          <Pill label={`Unlink ${text.name}`} onPress={() => void leave()} />
        </>
      ) : !handle ? <Body>{`Save your link name first. Then we can count your ${text.counted} for you.`}</Body> : (
        <>
          <Body>{`Put ${link} in your ${text.place}. That proves it is yours, and we then count your ${text.counted} for you.${network === 'instagram' ? ' It works for creator and business accounts.' : ''}`}</Body>
          <Pill label="Copy that link" onPress={() => { void Clipboard.setStringAsync(link); setNotice({ text: 'Link copied.' }); }} />
          <Field label={`Your ${text.name} name`} placeholder={text.example} autoCapitalize="none" autoCorrect={false} maxLength={200} value={name} onChangeText={setName} />
          <Pill kind="solid" label={busy ? 'Checking' : `Link ${text.name}`} disabled={busy || name.trim().length < 2} onPress={() => void join()} />
        </>
      )}
    </Panel>
  );
}
