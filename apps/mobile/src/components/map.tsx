// RoamCut. Author: Ajay Reddy Gopu
import { useEffect, useMemo, useRef, useState } from 'react';
import { WebView } from 'react-native-webview';
import { mapPage, type MapProps } from './map-page';

/** The live map on a phone. */
export function LiveMap({ style, center, pins, onPick }: MapProps) {
  const view = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  const first = useRef(center);
  // Built once: later changes are sent in, so the map glides instead of reloading.
  const html = useMemo(() => mapPage({ style, center }), [style]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (code: string) => view.current?.injectJavaScript(`${code};true`);
  useEffect(() => { if (ready) run(`showPins(${JSON.stringify(pins)})`); }, [ready, pins]);
  // The page already opens at the first point, and moving there would undo the pin framing.
  useEffect(() => { if (ready && center !== first.current) run(`goTo(${JSON.stringify(center)})`); }, [ready, center]);
  return (
    <WebView<object>
      ref={view} source={{ html, baseUrl: 'https://roamcut.app' }} originWhitelist={['*']} setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={(request) => request.url === 'about:blank' || request.url.startsWith('https://roamcut.app')}
      onMessage={({ nativeEvent }) => (nativeEvent.data === 'ready' ? setReady(true) : onPick(nativeEvent.data))}
    />
  );
}
