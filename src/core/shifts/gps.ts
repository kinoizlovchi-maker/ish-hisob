export const WORKPLACE_RADIUS = 10;
export const GPS_MAX_ACCURACY = 10;
export const GPS_MAX_AGE_MS = 10_000;

export class LocationMessage extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}

export interface PositionSample {
  coords: { latitude: number; longitude: number; accuracy: number | null };
  timestamp: number;
  mocked?: boolean;
}

export interface WorkplaceSnapshot {
  workplaceId: string;
  radius: number;
  sampledAt: string;
  checkedAt: string;
  accuracy: number;
  distance: number;
  mocked: false | null;
}

export function checkPosition(sample: PositionSample, now: number) {
  const { latitude, longitude, accuracy } = sample.coords;
  if (sample.mocked === true) throw new LocationMessage('gpsMocked', 'Soxta joylashuv signali aniqlandi.');
  if (!Number.isFinite(now) || !Number.isFinite(sample.timestamp) ||
      now - sample.timestamp > GPS_MAX_AGE_MS || sample.timestamp - now > 2_000) {
    throw new LocationMessage('gpsStale', 'GPS koordinatasi eskirgan. Qayta o‘lchab ko‘ring.');
  }
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180) throw new LocationMessage('gpsCoords', 'GPS koordinatasi yaroqsiz.');
  if (accuracy === null || !Number.isFinite(accuracy) || accuracy <= 0 || accuracy > GPS_MAX_ACCURACY) {
    throw new LocationMessage('gpsAccuracy', 'GPS aniqligi 10 metr talabiga yetmadi. Ochiq joyda qayta urinib ko‘ring.');
  }
  return { lat: latitude, lon: longitude, accuracy };
}

export function workplaceSnapshot(
  sample: PositionSample, workplace: { id: string; lat: number; lon: number }, now: number,
): WorkplaceSnapshot {
  const position = checkPosition(sample, now);
  if (!Number.isFinite(workplace.lat) || !Number.isFinite(workplace.lon)) throw new LocationMessage('gpsCoords', 'Ishxona koordinatasi yaroqsiz.');
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latDelta = radians(workplace.lat - position.lat);
  const lonDelta = radians(workplace.lon - position.lon);
  const value = Math.sin(latDelta / 2) ** 2 +
    Math.cos(radians(position.lat)) * Math.cos(radians(workplace.lat)) * Math.sin(lonDelta / 2) ** 2;
  const distance = 2 * 6_371_000 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, value))));
  if (distance > WORKPLACE_RADIUS) {
    throw new LocationMessage('gpsDistance', 'Ishxona ichida ekaningizni GPS bilan tasdiqlab bo‘lmadi.');
  }
  if (distance + position.accuracy > WORKPLACE_RADIUS) {
    throw new LocationMessage('gpsBoundary', 'Location accuracy does not confirm the workplace boundary.');
  }
  return {
    workplaceId: workplace.id, radius: WORKPLACE_RADIUS, sampledAt: new Date(sample.timestamp).toISOString(),
    checkedAt: new Date(now).toISOString(), accuracy: position.accuracy, distance, mocked: sample.mocked === false ? false : null,
  };
}
