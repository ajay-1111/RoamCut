// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Tabs } from 'expo-router';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from '@/components/icon';
import { font } from '@/components/ui';
import { useSession } from '@/lib/session';
import { useSettings } from '@/lib/settings';

const TABS: Record<string, { title: string; icon: IconName }> = {
  index: { title: 'Home', icon: 'home' }, map: { title: 'Map', icon: 'map' }, camera: { title: 'Film', icon: 'camera' },
  split: { title: 'Split', icon: 'split' }, me: { title: 'Me', icon: 'me' },
};

/** The bottom menu, with the camera in the middle. */
export default function TabsLayout() {
  const { profile } = useSession();
  const { flags } = useSettings();
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={({ route }) => {
        const tab = TABS[route.name] ?? { title: route.name, icon: 'home' as const };
        return {
          headerShown: false,
          animation: 'shift',
          title: tab.title,
          tabBarActiveTintColor: palette.mocha,
          tabBarInactiveTintColor: palette.muted,
          tabBarLabelStyle: { fontFamily: font.medium, fontSize: 12, lineHeight: 17 },
          tabBarStyle: { backgroundColor: palette.white, borderTopColor: palette.line, height: 74 + bottom, paddingBottom: 8 + bottom, paddingTop: 7 },
          tabBarIcon: ({ focused }) => (route.name === 'camera'
            ? <LinearGradient colors={palette.accent} locations={palette.accentStops} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.4 }} style={styles.film}><Icon name="camera" color={palette.white} size={22} /></LinearGradient>
            : <Icon name={tab.icon} color={focused ? palette.mocha : palette.muted} fill={focused ? palette.vanilla : 'none'} />),
        };
      }}
    >
      <Tabs.Screen name="index" />
      <Tabs.Protected guard={flags.vibe_map !== false}><Tabs.Screen name="map" /></Tabs.Protected>
      <Tabs.Protected guard={flags.spot_camera !== false}><Tabs.Screen name="camera" options={{ tabBarStyle: { display: 'none' } }} /></Tabs.Protected>
      {/* Payments are off for under 16s, so they do not see this tab. */}
      <Tabs.Protected guard={!profile?.guardian_id && flags.split_wallet !== false}><Tabs.Screen name="split" /></Tabs.Protected>
      <Tabs.Screen name="me" />
    </Tabs>
  );
}

const styles = StyleSheet.create({ film: { alignItems: 'center', borderRadius: 17, height: 34, justifyContent: 'center', marginTop: -2, width: 54 } });
