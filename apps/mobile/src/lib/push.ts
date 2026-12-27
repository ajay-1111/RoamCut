// RoamCut. Author: Ajay Reddy Gopu
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase';

let current: string | null = null;

/** Turns on phone alerts for this account. Quietly does nothing where they cannot work. */
export async function turnOnAlerts(): Promise<boolean> {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (Platform.OS === 'web' || !Device.isDevice || !projectId) return false;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', { name: 'Messages', importance: Notifications.AndroidImportance.DEFAULT });
  }
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) return false;
  current = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  const { error } = await supabase.rpc('save_push_token', { device_token: current });
  return !error;
}

/** Signs out, first making sure this phone stops getting the account's alerts. */
export async function signOut(): Promise<void> {
  if (current) await supabase.rpc('drop_push_token', { device_token: current });
  current = null;
  await supabase.auth.signOut();
}
