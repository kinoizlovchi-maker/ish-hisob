import type { WorkData } from '@/data/state';

export async function getWorkplace(workData: WorkData) {
  const state = workData.workplace.getSnapshot().data ?? await workData.workplace.refresh();
  if (!state) throw new Error('Ishxona manzilini o‘qib bo‘lmadi.');
  if (!state.available) throw new Error('Ishxona manzili uchun himoyalangan saqlash mavjud emas.');
  return state.current;
}
