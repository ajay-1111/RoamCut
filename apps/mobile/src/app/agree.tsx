// RoamCut. Author: Ajay Reddy Gopu
import { termsVersion } from '@roamcut/shared';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform } from 'react-native';
import { ReadTerms } from '@/components/terms';
import { signOut } from '@/lib/push';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { agreedJustNow } from '@/lib/consent';

/** Holds people here until they agree: new Google and Apple accounts, and everyone when the terms change. */
export default function Agree() {
  const { reload } = useSession();
  const [busy, setBusy] = useState(false);

  /** Records the agreement, then lets them in. */
  const agree = useCallback(async () => {
    setBusy(true);
    const { error } = await supabase.rpc('agree_to_terms', { version: termsVersion });
    if (!error) await reload();
    else if (Platform.OS !== 'web') Alert.alert('We could not save that', 'Check your connection and try again.');
    setBusy(false);
  }, [reload]);

  // Someone who agreed on the sign-up screen, then used Google or Apple, is not asked twice.
  useEffect(() => { if (agreedJustNow()) void agree(); }, [agree]);

  return <ReadTerms busy={busy} onAgree={() => void agree()} onClose={() => void signOut()} closeLabel="No thanks, sign me out" />;
}
