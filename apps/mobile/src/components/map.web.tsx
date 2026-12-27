// RoamCut. Author: Ajay Reddy Gopu
import { useEffect, useMemo, useRef, useState } from 'react';
import { mapPage, type MapProps } from './map-page';

/** The same map in a browser. */
export function LiveMap({ style, center, pins, onPick }: MapProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const first = useRef(center);
  const html = useMemo(() => mapPage({ style, center }), [style]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = (message: object) => frame.current?.contentWindow?.postMessage(message, '*');
  useEffect(() => {
    const hear = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      if (event.data === 'ready') setReady(true);
      else if (typeof event.data === 'string') onPick(event.data);
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [onPick]);
  useEffect(() => { if (ready) send({ pins }); }, [ready, pins]);
  // The page already opens at the first point, and moving there would undo the pin framing.
  useEffect(() => { if (ready && center !== first.current) send({ center }); }, [ready, center]);
  return <iframe ref={frame} title="Live map" sandbox="allow-scripts" srcDoc={html} style={{ border: 0, flex: 1, height: '100%', width: '100%' }} />;
}
