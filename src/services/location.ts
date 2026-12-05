import * as Location from 'expo-location';
import { LocationMessage } from '@/core/shifts/gps';

export async function readFreshLocation() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) {
    throw new LocationMessage(permission.canAskAgain ? 'gpsPermission' : 'gpsPermissionSettings', permission.canAskAgain
      ? 'Joylashuv ruxsati berilmadi.'
      : 'Joylashuvga ruxsat berish uchun qurilma sozlamalarini oching.');
  }
  if (!await Location.hasServicesEnabledAsync()) throw new LocationMessage('gpsUnavailable', 'Qurilmada joylashuv xizmatini yoqing.');
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new LocationMessage('gpsTimeout', 'GPS javob bermadi. Ochiq joyda qayta urinib ko‘ring.')), 20_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
