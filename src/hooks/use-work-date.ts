import { useSyncExternalStore } from 'react';

import { addCalendarDays, workDate, workInstant } from '@/core/datetime';

let date = workDate();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

export function refreshWorkDate() {
  const now = new Date();
  const nextDate = workDate(now);
  if (date !== nextDate) {
    date = nextDate;
    for (const listener of listeners) listener();
  }
  if (timer !== undefined) clearTimeout(timer);
  const midnight = workInstant(addCalendarDays(date, 1), '00:00');
  timer = setTimeout(refreshWorkDate, Math.max(1, midnight.getTime() - now.getTime()));
}

export function stopWorkDateTimer() {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const getDate = () => date;

export function useWorkDate() {
  return useSyncExternalStore(subscribe, getDate, getDate);
}
