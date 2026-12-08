export const gpsEnabled = process.env.EXPO_PUBLIC_GPS_ENABLED === 'true';

// The current server requires workplace evidence when opening organization shifts.
export function canStartShift(organization: boolean): boolean {
  return !organization || gpsEnabled;
}
