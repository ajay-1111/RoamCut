// RoamCut. Author: Ajay Reddy Gopu
import { palette } from '@roamcut/shared';
import { Tabs } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { font } from '@/components/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSession } from '@/lib/session';

const ICONS = {
  index: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z',
  split: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9.500 8h5M9.500 12h5',
  inbox: 'M6 16V10a6 6 0 0 1 12 0v6l2 2H4zM10 21h4',
  family: 'M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z',
};
const TITLES = { index: 'Home', split: 'Split', inbox: 'Inbox', family: 'Family' };

/** The bottom menu. */
export default function TabsLayout() {
  const { profile } = useSession();
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={({ route }) => {
        const name = route.name as keyof typeof ICONS;
        return {
          headerShown: false,
          animation: 'shift',
          title: TITLES[name],
          tabBarActiveTintColor: palette.mocha,
          tabBarInactiveTintColor: palette.muted,
          tabBarLabelStyle: { fontFamily: font.medium, fontSize: 12, lineHeight: 17 },
          tabBarStyle: { backgroundColor: palette.white, borderTopColor: palette.line, height: 72 + bottom, paddingBottom: 8 + bottom, paddingTop: 6 },
          tabBarIcon: ({ color, focused }) => (
            <Svg width={25} height={25} viewBox="0 0 24 24" fill={focused ? palette.vanilla : 'none'} stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <Path d={ICONS[name]} />
            </Svg>
          ),
        };
      }}
    >
      <Tabs.Screen name="index" />
      {/* Payments are off for under 16s, so they do not see this tab. */}
      <Tabs.Protected guard={!profile?.guardian_id}><Tabs.Screen name="split" /></Tabs.Protected>
      <Tabs.Screen name="inbox" />
      <Tabs.Screen name="family" />
    </Tabs>
  );
}
