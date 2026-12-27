// RoamCut. Author: Ajay Reddy Gopu
import * as Location from 'expo-location';
import { Platform } from 'react-native';

export type Point = { latitude: number; longitude: number };

/** Asks for the location, only when a feature needs it. Null means no. */
export async function whereAmI(): Promise<Point | null> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return null;
    const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { latitude: coords.latitude, longitude: coords.longitude };
  } catch {
    return null;
  }
}

/** Reads which way the phone points, so facts about what is in view come first. */
export async function whichWay(): Promise<number | undefined> {
  if (Platform.OS === 'web') return undefined;
  try {
    const { trueHeading, magHeading } = await Location.getHeadingAsync();
    return trueHeading >= 0 ? trueHeading : magHeading;
  } catch {
    return undefined;
  }
}
