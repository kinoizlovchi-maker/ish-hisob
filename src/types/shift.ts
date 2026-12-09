import type { WorkplaceSnapshot } from '@/core/shifts/gps';

import type { PayrollSnapshot } from '../../functions/src/payroll';

export type ShiftStatus = 'idle' | 'active' | 'completed';

export interface Shift {
  id: string;
  startedAt: string;
  endedAt: string | null;
  closedAt?: string;
  extensions?: { previousEnd: string; newEnd: string; editedAt: string }[];
  hourlyRate: number;
  payroll?: PayrollSnapshot;
  workplaceSnapshot?: WorkplaceSnapshot;
}
