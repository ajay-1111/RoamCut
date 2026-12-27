// RoamCut. Author: Ajay Reddy Gopu
import {
  InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold, useFonts,
} from '@expo-google-fonts/instrument-sans';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Body, Pill, Screen } from '@/components/ui';
import { SessionProvider, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';

/** Shows only the screens that this person's sign-in and age allow. */
function Routes() {
  const { gate, loading, reload } = useSession();
  if (loading) return null;
  if (gate === 'error') {
    return (
      <Screen title="We could not load your account">
        <Body>Check your connection and try again.</Body>
        <Pill kind="main" label="Try again" onPress={() => void reload()} />
        <Pill label="Sign out" onPress={() => void supabase.auth.signOut()} />
      </Screen>
    );
  }
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade_from_bottom' }}>
      <Stack.Protected guard={gate === 'ready'}><Stack.Screen name="(tabs)" /></Stack.Protected>
      <Stack.Protected guard={gate === 'needs-age'}><Stack.Screen name="age" /></Stack.Protected>
      <Stack.Protected guard={gate === 'needs-guardian'}><Stack.Screen name="guardian" /></Stack.Protected>
      <Stack.Protected guard={gate === 'signed-out'}><Stack.Screen name="sign-in" /></Stack.Protected>
    </Stack>
  );
}

/** Loads the font, then starts the app. */
export default function RootLayout() {
  const [ready, failed] = useFonts({ InstrumentSans_400Regular, InstrumentSans_500Medium, InstrumentSans_600SemiBold });
  if (!ready && !failed) return null;
  return (
    <SessionProvider>
      <StatusBar style="dark" />
      <Routes />
    </SessionProvider>
  );
}
