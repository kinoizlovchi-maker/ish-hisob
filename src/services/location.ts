import { LocationMessage } from '@/core/shifts/gps';
import { gpsEnabled } from '@/config/location';
import { captureLocation } from './location-capture';

let pending: ReturnType<typeof captureLocation> | undefined;

export function readFreshLocation() {
  if (!gpsEnabled) return Promise.reject(new LocationMessage('gpsDisabled', 'GPS bu versiyada o‘chirilgan.'));
  pending ??= import('expo-location').catch(() => {
    throw new LocationMessage('gpsModule', 'GPS native module unavailable.');
  }).then(Location => captureLocation({
    enabled: Location.hasServicesEnabledAsync,
    permission: Location.requestForegroundPermissionsAsync,
    watch: (sample, error) => Location.watchPositionAsync({
      accuracy: Location.Accuracy.Highest,
      mayShowUserSettingsDialog: false,
      timeInterval: 500,
      distanceInterval: 0,
    }, sample, error),
  })).finally(() => { pending = undefined; });
  return pending;
}
