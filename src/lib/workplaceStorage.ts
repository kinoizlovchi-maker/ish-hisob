import { StorageRuntimeError } from '@/data/storage/runtime-error';
import type { WorkData } from '@/data/state';

export async function getWorkplace(workData: WorkData) {
  const state = workData.workplace.getSnapshot().data ?? await workData.workplace.refresh();
  if (!state?.available) throw new StorageRuntimeError('SECURE_WORKPLACE');
  return state.current;
}
