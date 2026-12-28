// RoamCut. Author: Ajay Reddy Gopu
import { madeByAi } from '@roamcut/shared';
import { router } from 'expo-router';
import { Body, Panel, Pill, Title } from './ui';

/** Says that a computer made this, and gives people somewhere to turn when it is wrong. */
export function AiNotice({ about }: { about: string }) {
  return (
    <Panel style={{ gap: 10 }}>
      <Title small>{madeByAi.title}</Title>
      <Body>{madeByAi.text}</Body>
      <Body>{madeByAi.help}</Body>
      <Pill kind="outline" label="Report a problem" onPress={() => router.push({ pathname: '/report', params: { film: about } })} />
    </Panel>
  );
}
