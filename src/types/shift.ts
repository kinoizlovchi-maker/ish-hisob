import type { WorkplaceSnapshot } from '@/core/shifts/gps';

export type ShiftStatus = 'idle' | 'active' | 'completed';

export interface Shift {
  id: string;
  startedAt: string;
  endedAt: string | null;
  hourlyRate: number;
  workplaceSnapshot?: WorkplaceSnapshot;
}
