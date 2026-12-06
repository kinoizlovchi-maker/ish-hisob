import type { WorkplaceSnapshot } from '@/core/shifts/gps';

import type { PayrollSnapshot } from '../../functions/src/payroll';

export type ShiftStatus = 'idle' | 'active' | 'completed';

export interface Shift {
  id: string;
  startedAt: string;
  endedAt: string | null;
  hourlyRate: number;
  payroll?: PayrollSnapshot;
  workplaceSnapshot?: WorkplaceSnapshot;
}
