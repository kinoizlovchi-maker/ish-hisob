import { useEffect } from 'react';
import { AppState } from 'react-native';

import type { WorkData } from '@/data/state';
import { refreshWorkDate, stopWorkDateTimer } from './use-work-date';

export function useWorkDataLifecycle(workData: WorkData) {
  useEffect(() => {
    const refresh = () => {
      refreshWorkDate();
      void workData.refresh();
      workData.sync?.start();
    };
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
      else { stopWorkDateTimer(); workData.sync?.stop(); }
    });
    refresh();
    return () => {
      subscription.remove();
      workData.sync?.stop();
      stopWorkDateTimer();
    };
  }, [workData]);
}
