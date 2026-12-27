// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

/** Plays a clip on repeat. `from` and `to` preview a trim before anything is edited. */
export function Clip({ uri, from = 0, to, muted = true, style, onLength }: {
  uri: string; from?: number; to?: number; muted?: boolean; style?: StyleProp<ViewStyle>; onLength?: (seconds: number) => void;
}) {
  const player = useVideoPlayer(uri, (p) => { p.loop = true; p.muted = muted; p.timeUpdateEventInterval = 0.1; p.play(); });
  useEffect(() => { player.muted = muted; }, [player, muted]);
  useEffect(() => { player.currentTime = from; }, [player, from]);
  useEffect(() => {
    const time = player.addListener('timeUpdate', ({ currentTime }) => {
      if (currentTime < from - 0.2 || (to && currentTime >= to)) player.currentTime = from;
    });
    const load = player.addListener('sourceLoad', ({ duration }) => onLength?.(duration));
    // A local clip can load before this listener is ready.
    if (player.duration) onLength?.(player.duration);
    return () => { time.remove(); load.remove(); };
  }, [player, from, to, onLength]);
  return <VideoView player={player} nativeControls={false} contentFit="cover" style={[{ backgroundColor: palette.ink, borderRadius: 26, overflow: 'hidden' }, style]} />;
}
