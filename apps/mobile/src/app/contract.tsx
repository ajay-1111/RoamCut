// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Art } from '@/components/art';
import { Body, Field, font, Notice, Pill, Rise, Screen, Title } from '@/components/ui';
import { api, type ContractWarning } from '@/lib/api';

/** Points out contract clauses worth a question. It never says a contract is safe. */
export default function Contract() {
  const [text, setText] = useState('');
  const [warnings, setWarnings] = useState<ContractWarning[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  /** Sends the words to be read once. Nothing is stored. */
  async function check() {
    setBusy(true);
    const answer = await api<{ warnings: ContractWarning[] }>('POST', '/v1/contracts/check', { text });
    setBusy(false);
    setProblem(answer.ok ? '' : answer.message);
    if (answer.ok) setWarnings(answer.data.warnings);
  }

  return (
    <Screen back title="Check a contract">
      <Rise><Art name="shield" height={150} /></Rise>
      <Body>Paste the contract. We point out clauses that often cost creators. This is guidance, not legal advice, and it can miss things.</Body>
      {problem ? <Notice error text={problem} /> : null}
      {warnings === null ? (
        <Rise style={{ gap: 12 }}>
          <Field label="Contract" multiline style={{ minHeight: 280 }} maxLength={60000} value={text} onChangeText={setText} />
          <Pill kind="main" disabled={busy || text.trim().length < 40} label={busy ? 'Reading…' : 'Check it'} onPress={() => void check()} />
          <Body>We read it once and do not keep it. Take out names and addresses first if you like.</Body>
        </Rise>
      ) : (
        <>
          <Title small>{warnings.length ? `${warnings.length} to ask about` : 'Nothing stood out'}</Title>
          {warnings.length === 0 && <Body>That does not mean it is safe. For anything big, ask a solicitor or a creators' union.</Body>}
          {warnings.map((w, i) => (
            <Rise key={w.quote} order={i} style={styles.card}>
              <Text style={styles.quote}>{`“${w.quote}”`}</Text>
              <Body>{w.why}</Body>
              <Text style={styles.ask}>{`Ask for: ${w.ask}`}</Text>
            </Rise>
          ))}
          <Pill style={{ marginTop: 'auto' }} label="Check another" onPress={() => { setWarnings(null); setText(''); }} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: palette.cream, borderRadius: 24, gap: 8, padding: 18 },
  quote: { color: palette.ink, fontFamily: font.medium, fontSize: 17, lineHeight: 24 },
  ask: { color: palette.ink, fontFamily: font.semibold, fontSize: 16, lineHeight: 23 },
});
