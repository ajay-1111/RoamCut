// RoamCut. Author: Ajay Reddy Gopu
'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { Result } from '@/components/action-form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { scanPass } from './actions';

type Detector = { detect: (from: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type WithDetector = { BarcodeDetector?: new (options: { formats: string[] }) => Detector };

/** Reads a pass with the camera where the browser can, or by typing its code. */
export function Scanner() {
  const [result, submit, pending] = useActionState(scanPass, null);
  const [camera, setCamera] = useState<'off' | 'on' | 'none'>('off');
  const video = useRef<HTMLVideoElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const code = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (camera !== 'on') return;
    const Detect = (window as unknown as WithDetector).BarcodeDetector;
    if (!Detect || !navigator.mediaDevices) { setCamera('none'); return; }
    const detector = new Detect({ formats: ['qr_code'] });
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let last = '';
    const look = async () => {
      if (stopped || !video.current) return;
      const [found] = await detector.detect(video.current).catch(() => []);
      // The same pass stays in view for a while, so it is sent only once.
      if (found && found.rawValue !== last && code.current) {
        last = found.rawValue;
        code.current.value = found.rawValue;
        form.current?.requestSubmit();
      }
      timer = setTimeout(() => void look(), 400);
    };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(async (s) => {
      if (stopped) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      if (video.current) { video.current.srcObject = s; await video.current.play(); }
      void look();
    }).catch(() => setCamera('none'));
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [camera]);

  return (
    <div className="grid items-start gap-8 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-lg bg-accent">
          {camera === 'on' ? <video ref={video} muted playsInline aria-label="Camera view" className="absolute inset-0 size-full object-cover" /> : <Button variant="solid" onClick={() => setCamera('on')} disabled={camera === 'none'}>{camera === 'none' ? 'Use the code below' : 'Use the camera'}</Button>}
          {camera === 'on' && <span aria-hidden className="pointer-events-none absolute inset-[18%] rounded-lg border-4 border-white" />}
        </div>
        {camera === 'none' && <p className="text-muted-foreground">This browser cannot read QR codes, or the camera is blocked. Chrome on Android can. Typing the code always works.</p>}
      </div>
      <form ref={form} action={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-[15px] font-medium">Pass code<Input ref={code} name="code" autoComplete="off" autoCapitalize="characters" placeholder="ABCD EFGH JKLM" required className="h-16 text-xl uppercase tracking-widest" /></label>
        <Button disabled={pending}>{pending ? 'Checking…' : 'Check this pass'}</Button>
        {result?.ok ? (
          <div key={`${result.holder}${result.title}`} role="status" className="animate-rise rounded-lg bg-primary p-6 text-primary-foreground">
            <p className="text-3xl font-medium">{result.message}</p><p className="mt-2 text-lg">{result.holder}</p><p>{result.title}</p>
          </div>
        ) : <Result result={result} />}
      </form>
    </div>
  );
}
