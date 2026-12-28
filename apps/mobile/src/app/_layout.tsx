// RoamCut. Author: Ajay Reddy Gopu
import {
  InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold, useFonts,
} from '@expo-google-fonts/instrument-sans';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Alerts } from '@/components/alerts';
import { Body, Pill, Screen } from '@/components/ui';
import { signOut } from '@/lib/push';
import { SessionProvider, useSession } from '@/lib/session';
import { SettingsProvider } from '@/lib/settings';
import { supabase } from '@/lib/supabase';

/** Shows only the screens that this person's sign-in and age allow. */
function Routes() {
  const { gate, loading, reload, age, session } = useSession();
  useEffect(() => { if (gate === 'ready') void supabase.rpc('mark_active').then(); }, [gate]);
  if (loading) return null;
  if (gate === 'error') {
    return (
      <Screen title="We could not load your account">
        <Body>Check your connection and try again.</Body>
        <Pill kind="main" label="Try again" onPress={() => void reload()} />
        <Pill label="Sign out" onPress={() => void signOut()} />
      </Screen>
    );
  }
  const ready = gate === 'ready';
  return (
    <>
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Protected guard={ready}>
        <Stack.Screen name="(tabs)" />
        {['edit', 'film', 'quiz', 'inbox', 'ticket/[id]', 'report', 'script', 'studio', 'outfits', 'passes', 'family', 'plan', 'account', 'legal'].map((name) => <Stack.Screen key={name} name={name} />)}
      </Stack.Protected>
      <Stack.Protected guard={ready && age >= 18}>
        {['director', 'post', 'deals', 'deal/[id]', 'contract', 'kit'].map((name) => <Stack.Screen key={name} name={name} />)}
      </Stack.Protected>
      <Stack.Protected guard={gate === 'needs-terms'}><Stack.Screen name="agree" /></Stack.Protected>
      <Stack.Protected guard={gate === 'needs-age'}><Stack.Screen name="age" /></Stack.Protected>
      <Stack.Protected guard={gate === 'needs-guardian'}><Stack.Screen name="guardian" /></Stack.Protected>
      <Stack.Protected guard={gate === 'signed-out'}><Stack.Screen name="sign-in" /></Stack.Protected>
      <Stack.Protected guard={gate === 'needs-code'}><Stack.Screen name="code" /></Stack.Protected>
    </Stack>
    {ready && session && <Alerts userId={session.user.id} />}
    </>
  );
}

/** Loads the font, then starts the app. */
export default function RootLayout() {
  const [ready, failed] = useFonts({ InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold });
  if (!ready && !failed) return null;
  return (
    <SettingsProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <Routes />
      </SessionProvider>
    </SettingsProvider>
  );
}
