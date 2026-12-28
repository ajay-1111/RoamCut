// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraType } from 'expo-camera';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, SlideInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Icon } from '@/components/icon';
import { Art } from '@/components/art';
import { ScriptView } from '@/components/script-view';
import { Body, font, goBack, Notice, Pill, Screen } from '@/components/ui';
import { api, type Light, type Script } from '@/lib/api';
import { chooseClip, toJpeg } from '@/lib/media';
import { whereAmI, whichWay } from '@/lib/place';

const LONGEST = 60;

/** Turns a weather reading into one short filming tip. */
function lightTip(light: Light): string {
  if (light.rain_percent >= 60) return 'Rain is likely. Stay under cover';
  const minutes = (new Date(light.sunset).getTime() - Date.now()) / 60_000;
  if (minutes < 0) return 'It is dark. Find a lit spot';
  if (minutes < 75) return 'Golden light now. Film quickly';
  return light.cloud_percent > 60 ? 'Soft, even light. Good for faces' : 'Bright sun. Keep it behind you';
}

/** Films a place, with a script made only from sourced facts about it. */
export default function Camera() {
  const camera = useRef<CameraView>(null);
  const [cameraAllowed, askCamera] = useCameraPermissions();
  const [soundAllowed, askSound] = useMicrophonePermissions();
  const [active, setActive] = useState(false);
  const [facing, setFacing] = useState<CameraType>('back');
  const [mode, setMode] = useState<'picture' | 'video'>('picture');
  const [recording, setRecording] = useState(false);
  const [script, setScript] = useState<Script | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | string>('idle');

  // The camera runs only while this screen is showing.
  useFocusEffect(useCallback(() => { setActive(true); return () => { setActive(false); setRecording(false); }; }, []));

  /** Looks at the place and asks for a script. The picture is optional, so a failed one is fine. */
  async function spot() {
    setState('busy');
    const here = await whereAmI();
    if (!here) return setState('Allow location to get facts about where you are. You can still film without it.');
    let picture: string | undefined;
    try {
      const shot = await camera.current?.takePictureAsync({ quality: 0.5, shutterSound: false });
      if (shot) picture = (await toJpeg(shot.uri, 768)).base64;
    } catch { /* carry on without it */ }
    const answer = await api<Script>('POST', '/v1/stories', { ...here, heading: await whichWay(), image_jpeg_base64: picture });
    if (!answer.ok) return setState(answer.message);
    setScript(answer.data);
    setState('idle');
  }

  const edit = (uri: string) => router.push({ pathname: '/edit', params: { uri, bpm: script?.story?.bpm ?? '', title: script?.facts[0]?.title ?? '' } });

  /** Starts or stops filming, then opens the editor. */
  async function film() {
    if (recording) { camera.current?.stopRecording(); return; }
    if (!soundAllowed?.granted) await askSound();
    setMode('video');
    setRecording(true);
    try {
      // The camera needs a moment to change from photo to video.
      await new Promise((done) => setTimeout(done, 350));
      const clip = await camera.current?.recordAsync({ maxDuration: LONGEST });
      if (clip) edit(clip.uri);
    } catch {
      setState('The clip did not record. Try again.');
    }
    setRecording(false);
    setMode('picture');
  }

  /** Uses a clip that is already on the phone. */
  async function choose() {
    const uri = await chooseClip();
    if (uri) edit(uri);
  }

  if (!cameraAllowed) return <View style={styles.frame} />;
  if (!cameraAllowed.granted) {
    return (
      <Screen back title="Spot and film">
        <Art name="camera" height={260} />
        <Body>Point your camera at a place. RoamCut finds checked facts about it, writes three short lines to say and tells you where to stand.</Body>
        <Body>We ask for the camera, and for the microphone when you film. We use them only while this screen is open.</Body>
        <Pill kind="main" label={cameraAllowed.canAskAgain ? 'Allow the camera' : 'Allow the camera in Settings'} disabled={!cameraAllowed.canAskAgain} onPress={() => void askCamera()} />
        <Pill label="Choose a clip instead" onPress={() => void choose()} />
      </Screen>
    );
  }
  return (
    <View style={styles.frame}>
      {active && <CameraView ref={camera} style={StyleSheet.absoluteFill} facing={facing} mode={mode} videoQuality="1080p" />}
      <SafeAreaView edges={['top']} style={styles.top}>
        <Round name="close" label="Close" onPress={goBack} />
        {script && <Text numberOfLines={1} style={styles.place}>{script.facts[0]?.title}</Text>}
        <Round name="flip" label="Flip the camera" disabled={recording} onPress={() => setFacing(facing === 'back' ? 'front' : 'back')} />
      </SafeAreaView>
      {script?.light && <Animated.Text entering={FadeInDown.springify()} style={styles.tip}>{lightTip(script.light)}</Animated.Text>}
      <View pointerEvents="none" style={styles.guide} />
      <Animated.View entering={SlideInDown.springify().damping(20)} style={styles.sheet}>
        <ScrollView style={{ maxHeight: 250 }} contentContainerStyle={{ gap: 12 }}>
          {state !== 'idle' && state !== 'busy' && <Notice error text={state} />}
          {script ? <ScriptView key={script.facts[0]?.url} script={script} /> : <Body>Point at a landmark, then ask for a script. Every fact comes with its source.</Body>}
        </ScrollView>
        <View style={styles.controls}>
          <Pill style={styles.side} disabled={state === 'busy' || recording} label={state === 'busy' ? 'Looking…' : script ? 'New script' : 'Get a script'} onPress={() => void spot()} />
          <Pressable accessibilityRole="button" accessibilityLabel={recording ? 'Stop filming' : 'Start filming'} onPress={() => void film()} style={styles.shutter}>
            <View style={recording ? styles.stop : styles.start} />
          </Pressable>
          <Pill style={styles.side} disabled={recording} label="My clips" onPress={() => void choose()} />
        </View>
      </Animated.View>
    </View>
  );
}

/** A round button that stays readable over the picture. */
function Round({ name, label, disabled, onPress }: { name: 'close' | 'flip'; label: string; disabled?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={styles.round}><Icon name={name} color={palette.white} /></Pressable>;
}

const styles = StyleSheet.create({
  frame: { backgroundColor: palette.ink, flex: 1, justifyContent: 'space-between' },
  top: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between', padding: 16 },
  round: { alignItems: 'center', backgroundColor: palette.ink, borderRadius: 24, height: 48, justifyContent: 'center', width: 48 },
  place: { backgroundColor: palette.ink, borderRadius: 24, color: palette.white, flexShrink: 1, fontFamily: font.medium, fontSize: 16, lineHeight: 48, overflow: 'hidden', paddingHorizontal: 20 },
  tip: { alignSelf: 'center', backgroundColor: palette.white, borderRadius: 18, color: palette.ink, fontFamily: font.medium, fontSize: 15, overflow: 'hidden', paddingHorizontal: 16, paddingVertical: 9 },
  guide: { borderColor: palette.white, borderRadius: 30, borderStyle: 'dashed', borderWidth: 2, flex: 1, margin: 40, marginBottom: 30 },
  sheet: { backgroundColor: palette.white, borderTopLeftRadius: 32, borderTopRightRadius: 32, gap: 16, padding: 22, paddingBottom: 34 },
  controls: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  side: { flex: 1 },
  shutter: { alignItems: 'center', borderColor: palette.red, borderRadius: 38, borderWidth: 4, height: 76, justifyContent: 'center', width: 76 },
  start: { backgroundColor: palette.red, borderRadius: 28, height: 56, width: 56 },
  stop: { backgroundColor: palette.red, borderRadius: 8, height: 30, width: 30 },
});
