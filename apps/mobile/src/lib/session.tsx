// RoamCut. Author: Ajay Reddy Gopu
import type { Tables } from '@roamcut/database';
import { mustAgree } from '@roamcut/shared';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { supabase } from './supabase';

type Profile = Tables<'profiles'>;
type SessionState = {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  /** Which gate the person is at: a failed load is "error", never "ready". */
  gate: 'signed-out' | 'needs-code' | 'error' | 'needs-terms' | 'needs-age' | 'needs-guardian' | 'ready';
  reload: () => Promise<void>;
  /** Whole years, or 0 before a birth date is set. */
  age: number;
};
const SessionContext = createContext<SessionState | null>(null);

/** Whole years on today's date. The database makes the real decision; this only picks a screen. */
function ageFrom(born: string): number {
  const today = new Date().toISOString().slice(0, 10);
  return Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (today.slice(5) < born.slice(5) ? 1 : 0);
}

/** Picks the screen group from what we know about the person. */
function gateFor(session: Session | null, profile: Profile | null, needsCode: boolean): SessionState['gate'] {
  if (!session) return 'signed-out';
  if (needsCode) return 'needs-code';
  if (!profile) return 'error';
  if (mustAgree(profile.terms_version)) return 'needs-terms';
  if (!profile.birth_date) return 'needs-age';
  return ageFrom(profile.birth_date) < 16 && !profile.guardian_id ? 'needs-guardian' : 'ready';
}

/** Keeps the session and profile, and shares them with every screen. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const userId = session?.user.id;

  // Supabase must not be called inside this callback, so the profile loads below.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) { setProfile(null); setNeedsCode(false); }
      setLoading(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  /** Reads the profile again, for example after the age or guardian changes. */
  const reload = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
    // The database refuses everything until someone with two-step sign-in enters their code.
    setNeedsCode(error?.code === '42501');
    setProfile(data);
    setLoadedFor(userId);
  }, [userId]);
  useEffect(() => { void reload(); }, [reload]);

  const value = useMemo(
    () => ({ session, profile, loading: loading || (!!userId && loadedFor !== userId), gate: gateFor(session, profile, needsCode), reload, age: profile?.birth_date ? ageFrom(profile.birth_date) : 0 }),
    [session, profile, needsCode, loading, loadedFor, userId, reload],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

/** Reads the shared session. */
export function useSession(): SessionState {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession needs SessionProvider');
  return value;
}
