import { memo, useEffect, useState } from 'react';
import { ThemedText } from '@/components/themed-text';

export const ShiftTimer = memo(function ShiftTimer({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const ticker = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(ticker);
  }, []);
  const seconds = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  const value = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(part => String(part).padStart(2, '0')).join(':');
  return <ThemedText style={{ fontSize: 29, lineHeight: 36, fontWeight: '800', fontVariant: ['tabular-nums'] }}>{value}</ThemedText>;
});
