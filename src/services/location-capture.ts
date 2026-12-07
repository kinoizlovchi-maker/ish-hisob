import { checkPosition, LocationMessage, type PositionSample } from '@/core/shifts/gps';

interface LocationPort {
  permission(): Promise<{ granted: boolean; canAskAgain: boolean; android?: { accuracy: string } }>;
  enabled(): Promise<boolean>;
  watch(sample: (value: PositionSample) => void, error: () => void): Promise<{ remove(): void }>;
}

const error = (code: string) => new LocationMessage(code, code);

export async function captureLocation(port: LocationPort, timeout = 25000, now = Date.now): Promise<PositionSample> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let subscription: { remove(): void } | undefined;
  let stopped = false;
  let lastSignal: LocationMessage | undefined;
  try {
    return await Promise.race([new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(lastSignal ?? error('gpsTimeout')), timeout);
    }), (async () => {
      if (!await port.enabled()) throw error('gpsUnavailable');
      if (stopped) throw error('gpsTimeout');
      const permission = await port.permission();
      if (!permission.granted) throw error(permission.canAskAgain ? 'gpsPermission' : 'gpsPermissionSettings');
      if (permission.android?.accuracy === 'coarse') throw error('gpsPrecise');
      if (stopped) throw error('gpsTimeout');
      if (!await port.enabled()) throw error('gpsUnavailable');
      if (stopped) throw error('gpsTimeout');
      return new Promise<PositionSample>((resolve, reject) => {
        void port.watch(value => {
          if (stopped) return;
          try {
            checkPosition(value, now());
            resolve(value);
          } catch (cause) {
            if (!(cause instanceof LocationMessage) || cause.code === 'gpsMocked') reject(cause);
            else lastSignal = cause;
          }
        }, () => reject(error('gpsProvider'))).then(handle => {
          if (stopped) handle.remove();
          else subscription = handle;
        }, reject);
      });
    })()]);
  } catch (cause) {
    throw cause instanceof LocationMessage ? cause : error('gpsProvider');
  } finally {
    stopped = true;
    clearTimeout(timer);
    subscription?.remove();
  }
}
