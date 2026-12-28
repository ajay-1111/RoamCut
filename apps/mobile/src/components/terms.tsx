// RoamCut. Author: Ajay Reddy Gopu
import { privacy, terms, termsVersion, type Section } from '@roamcut/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { Body, Choices, Pill, Rise, Screen, Title } from './ui';

const PARTS = [{ value: 'terms', label: 'Terms' }, { value: 'privacy', label: 'Privacy' }] as const;

/** One long text, a heading at a time. */
function Sections({ list }: { list: Section[] }) {
  return <View style={{ gap: 16 }}>{list.map((s) => <View key={s.title} style={{ gap: 4 }}><Title small>{s.title}</Title><Body>{s.text}</Body></View>)}</View>;
}

/** The terms, then the privacy notice. The button to agree is at the very end, after all the words. */
export function ReadTerms({ busy, onAgree, onClose, closeLabel = 'Not now' }: { busy?: boolean; onAgree: () => void; onClose: () => void; closeLabel?: string }) {
  return (
    <Screen title="Before you start">
      <Body>Please read this to the end. It says what RoamCut does, what we expect from you and how we look after your information.</Body>
      <Title>Terms and conditions</Title>
      <Sections list={terms} />
      <Title>Privacy notice</Title>
      <Sections list={privacy} />
      <Body>{`Last changed on ${termsVersion.split('-').reverse().join('/')}.`}</Body>
      <Pill kind="main" disabled={busy} label="I have read this and I agree" onPress={onAgree} />
      <Pill label={closeLabel} onPress={onClose} />
    </Screen>
  );
}

/** The same words for anyone who wants to read them again. */
export function TermsAgain() {
  const [part, setPart] = useState<(typeof PARTS)[number]['value']>('terms');
  return (
    <Screen back title="Terms and privacy">
      <Choices options={PARTS} value={part} onChange={setPart} />
      <Rise key={part}><Sections list={part === 'terms' ? terms : privacy} /></Rise>
    </Screen>
  );
}
